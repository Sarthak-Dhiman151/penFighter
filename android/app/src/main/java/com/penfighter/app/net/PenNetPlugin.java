package com.penfighter.app.net;

import android.app.Activity;
import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Local WiFi transport for LAN pen-fight matches.
 *
 * <p>One device is the host: it opens a TCP {@link ServerSocket} and advertises it
 * on the LAN via NSD (service type {@code _penfighter._tcp.}) so other phones can
 * discover it without typing an IP. Every other device is a client: it discovers
 * the service, resolves its host/port, and connects a plain TCP socket.
 *
 * <p>Messages are newline-delimited JSON strings. The JS layer JSON-encodes a
 * {@code NetMessage} into the {@code message} string and parses it back on receipt,
 * so this class never has to understand the game protocol — it just frames bytes.
 *
 * <p>All socket I/O happens on background threads; events are posted back to the
 * main thread before {@code notifyListeners}, since the WebView bridge expects to
 * be touched from the UI thread.
 */
@CapacitorPlugin(name = "PenNet")
public class PenNetPlugin extends Plugin {

    private static final String SERVICE_TYPE = "_penfighter._tcp.";
    private static final int DEFAULT_PORT = 47631;

    // ---- Host state ----
    private ServerSocket serverSocket;
    private Thread acceptThread;
    private final Map<String, ClientConn> clients = new ConcurrentHashMap<>();
    private final AtomicInteger clientSeq = new AtomicInteger(1);
    private NsdManager nsdManager;
    private NsdManager.RegistrationListener registrationListener;

    // ---- Client state ----
    private Socket hostSocket;
    private PrintWriter hostWriter;
    private Thread hostReaderThread;
    private NsdManager.DiscoveryListener discoveryListener;
    /** Service names with a resolve already in flight (NSD rejects concurrent resolves). */
    private final java.util.Set<String> resolving = java.util.Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final NsdManager.ResolveListener resolveListener = new NsdManager.ResolveListener() {
        @Override
        public void onResolveFailed(NsdServiceInfo serviceInfo, int errorCode) {
            resolving.remove(serviceInfo.getServiceName());
            emit("nsdError", new JSObject().put("phase", "resolve").put("code", errorCode));
        }

        @Override
        public void onServiceResolved(NsdServiceInfo serviceInfo) {
            resolving.remove(serviceInfo.getServiceName());
            final String host = firstHostAddress(serviceInfo);
            if (host == null) {
                emit("nsdError", new JSObject().put("phase", "resolve").put("code", -1));
                return;
            }
            JSObject o = new JSObject();
            o.put("name", serviceInfo.getServiceName());
            o.put("host", host);
            o.put("port", serviceInfo.getPort());
            emit("serviceFound", o);
        }
    };

    /**
     * Resolved host address. {@code getHost()} is deprecated from API 34 and can
     * return null there, so prefer {@code getHostAddresses()} on new devices.
     */
    private static String firstHostAddress(NsdServiceInfo serviceInfo) {
        if (Build.VERSION.SDK_INT >= 34) {
            if (!serviceInfo.getHostAddresses().isEmpty()) {
                return serviceInfo.getHostAddresses().get(0).getHostAddress();
            }
            return null;
        }
        if (serviceInfo.getHost() == null) return null;
        return serviceInfo.getHost().getHostAddress();
    }

    private static final class ClientConn {
        final String id;
        final Socket socket;
        final PrintWriter writer;

        ClientConn(String id, Socket socket, PrintWriter writer) {
            this.id = id;
            this.socket = socket;
            this.writer = writer;
        }
    }

    // -----------------------------------------------------------------------
    // Host
    // -----------------------------------------------------------------------

    @PluginMethod
    public void startHost(PluginCall call) {
        if (serverSocket != null) {
            call.resolve(new JSObject().put("alreadyRunning", true).put("port", serverSocket.getLocalPort()));
            return;
        }
        final int requestedPort = call.getInt("port", DEFAULT_PORT);
        final String serviceName = call.getString("serviceName", "PEN FIGHT");
        try {
            serverSocket = new ServerSocket(requestedPort);
            final int port = serverSocket.getLocalPort();
            clients.clear();
            clientSeq.set(1);
            acceptThread = new Thread(this::acceptLoop, "pennet-host-accept");
            acceptThread.start();
            registerNsd(serviceName, port);
            call.resolve(new JSObject().put("port", port).put("serviceName", serviceName));
        } catch (IOException e) {
            serverSocket = null;
            call.reject("Failed to start host: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void stopHost(PluginCall call) {
        teardownHost();
        call.resolve();
    }

    @PluginMethod
    public void broadcast(PluginCall call) {
        final String message = call.getString("message", null);
        if (message != null) {
            for (ClientConn conn : clients.values()) {
                writeLine(conn, message);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void sendToClient(PluginCall call) {
        final String clientId = call.getString("clientId", null);
        final String message = call.getString("message", null);
        if (clientId != null && message != null) {
            final ClientConn conn = clients.get(clientId);
            if (conn != null) {
                writeLine(conn, message);
            }
        }
        call.resolve();
    }

    private void acceptLoop() {
        while (serverSocket != null && !serverSocket.isClosed()) {
            try {
                final Socket socket = serverSocket.accept();
                final String id = "c" + clientSeq.getAndIncrement();
                final PrintWriter writer = new PrintWriter(socket.getOutputStream(), true);
                clients.put(id, new ClientConn(id, socket, writer));
                emit("clientConnected", new JSObject().put("clientId", id));
                new Thread(() -> clientReader(id, socket), "pennet-client-" + id).start();
            } catch (IOException e) {
                if (serverSocket != null && !serverSocket.isClosed()) {
                    Log.w("PenNet", "accept loop error", e);
                }
                break;
            }
        }
    }

    private void clientReader(final String id, final Socket socket) {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream()))) {
            String line;
            while ((line = reader.readLine()) != null) {
                final JSObject o = new JSObject();
                o.put("clientId", id);
                o.put("message", line);
                emit("clientMessage", o);
            }
        } catch (IOException ignored) {
            // socket closed — fall through to disconnect handling
        } finally {
            clients.remove(id);
            closeQuietly(socket);
            emit("clientDisconnected", new JSObject().put("clientId", id));
        }
    }

    private void registerNsd(final String serviceName, final int port) {
        final Activity activity = getActivity();
        if (activity == null) {
            emit("nsdError", new JSObject().put("phase", "register").put("code", -1));
            return;
        }
        nsdManager = (NsdManager) activity.getSystemService(Context.NSD_SERVICE);
        final NsdServiceInfo info = new NsdServiceInfo();
        info.setServiceName(serviceName);
        info.setServiceType(SERVICE_TYPE);
        info.setPort(port);
        registrationListener = new NsdManager.RegistrationListener() {
            @Override
            public void onRegistrationFailed(NsdServiceInfo serviceInfo, int errorCode) {
                emit("nsdError", new JSObject().put("phase", "register").put("code", errorCode));
            }

            @Override
            public void onUnregistrationFailed(NsdServiceInfo serviceInfo, int errorCode) {
                // no-op
            }

            @Override
            public void onServiceRegistered(NsdServiceInfo serviceInfo) {
                emit("hostReady", new JSObject().put("serviceName", serviceInfo.getServiceName()));
            }

            @Override
            public void onServiceUnregistered(NsdServiceInfo serviceInfo) {
                // no-op
            }
        };
        try {
            nsdManager.registerService(info, NsdManager.PROTOCOL_DNS_SD, registrationListener);
        } catch (Exception e) {
            // IllegalArgumentException etc. (e.g. listener already registered)
            registrationListener = null;
            Log.w("PenNet", "registerService failed", e);
            emit("nsdError", new JSObject().put("phase", "register").put("code", -2));
        }
    }

    private void teardownHost() {
        if (nsdManager != null && registrationListener != null) {
            try {
                nsdManager.unregisterService(registrationListener);
            } catch (Exception ignored) {
                // best effort
            }
            registrationListener = null;
        }
        for (ClientConn conn : clients.values()) {
            closeQuietly(conn.socket);
        }
        clients.clear();
        if (acceptThread != null) {
            acceptThread.interrupt();
            acceptThread = null;
        }
        if (serverSocket != null) {
            closeQuietly(serverSocket);
            serverSocket = null;
        }
    }

    // -----------------------------------------------------------------------
    // Client
    // -----------------------------------------------------------------------

    @PluginMethod
    public void startDiscovery(PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity not available");
            return;
        }
        nsdManager = (NsdManager) activity.getSystemService(Context.NSD_SERVICE);
        discoveryListener = new NsdManager.DiscoveryListener() {
            @Override
            public void onDiscoveryStarted(String registrationType) {
                // no-op
            }

            @Override
            public void onDiscoveryStopped(String serviceType) {
                // no-op
            }

            @Override
            public void onServiceFound(NsdServiceInfo serviceInfo) {
                // NSD frequently reports the same service repeatedly; concurrent
                // resolveService calls fail with ALREADY_ACTIVE, so gate on name.
                final String name = serviceInfo.getServiceName();
                if (resolving.add(name)) {
                    nsdManager.resolveService(serviceInfo, resolveListener);
                }
            }

            @Override
            public void onServiceLost(NsdServiceInfo serviceInfo) {
                emit("serviceLost", new JSObject().put("name", serviceInfo.getServiceName()));
            }

            @Override
            public void onStartDiscoveryFailed(String serviceType, int errorCode) {
                emit("nsdError", new JSObject().put("phase", "discover").put("code", errorCode));
            }

            @Override
            public void onStopDiscoveryFailed(String serviceType, int errorCode) {
                // no-op
            }
        };
        try {
            nsdManager.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discoveryListener);
        } catch (Exception e) {
            discoveryListener = null;
            Log.w("PenNet", "discoverServices failed", e);
            call.reject("Discovery failed to start: " + e.getMessage(), e);
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void stopDiscovery(PluginCall call) {
        if (nsdManager != null && discoveryListener != null) {
            try {
                nsdManager.stopServiceDiscovery(discoveryListener);
            } catch (Exception ignored) {
                // best effort
            }
            discoveryListener = null;
        }
        call.resolve();
    }

    @PluginMethod
    public void connect(PluginCall call) {
        final String host = call.getString("host", null);
        final int port = call.getInt("port", DEFAULT_PORT);
        if (host == null) {
            call.reject("host is required");
            return;
        }
        new Thread(() -> {
            try {
                hostSocket = new Socket(host, port);
                hostWriter = new PrintWriter(hostSocket.getOutputStream(), true);
                emit("connected", new JSObject().put("host", host).put("port", port));
                hostReaderThread = new Thread(this::hostReader, "pennet-host-reader");
                hostReaderThread.start();
                resolveOnMain(call, new JSObject().put("host", host).put("port", port));
            } catch (IOException e) {
                resolveOnMainFailure(call, "Could not connect: " + e.getMessage());
            }
        }, "pennet-connect").start();
    }

    @PluginMethod
    public void send(PluginCall call) {
        final String message = call.getString("message", null);
        if (message != null && hostWriter != null) {
            synchronized (hostWriter) {
                hostWriter.write(message);
                hostWriter.write("\n");
                hostWriter.flush();
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void stopClient(PluginCall call) {
        teardownClient();
        call.resolve();
    }

    private void hostReader() {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(hostSocket.getInputStream()))) {
            String line;
            while ((line = reader.readLine()) != null) {
                final JSObject o = new JSObject();
                o.put("message", line);
                emit("message", o);
            }
        } catch (IOException ignored) {
            // socket closed
        } finally {
            emit("disconnected", new JSObject());
            teardownClient();
        }
    }

    private void teardownClient() {
        closeQuietly(hostSocket);
        hostSocket = null;
        hostWriter = null;
        if (hostReaderThread != null) {
            hostReaderThread.interrupt();
            hostReaderThread = null;
        }
    }

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    private void writeLine(final ClientConn conn, final String message) {
        if (conn == null || conn.writer == null) return;
        synchronized (conn.writer) {
            conn.writer.write(message);
            conn.writer.write("\n");
            conn.writer.flush();
        }
    }

    private void emit(final String event, final JSObject data) {
        final Activity activity = getActivity();
        if (activity == null) return;
        activity.runOnUiThread(() -> notifyListeners(event, data));
    }

    private void resolveOnMain(final PluginCall call, final JSObject data) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.resolve(data);
            return;
        }
        activity.runOnUiThread(() -> call.resolve(data));
    }

    private void resolveOnMainFailure(final PluginCall call, final String message) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject(message);
            return;
        }
        activity.runOnUiThread(() -> call.reject(message));
    }

    private static void closeQuietly(final java.io.Closeable closeable) {
        if (closeable == null) return;
        try {
            closeable.close();
        } catch (IOException ignored) {
            // best effort
        }
    }
}
