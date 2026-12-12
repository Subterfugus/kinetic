package io.github.subterfugus.kinetic;

import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/** A single OAuth return, never a general HTTP server. No Android classes so it can run in a JVM test. */
final class ChatGPTListener implements Closeable {
    private final ServerSocket server;
    private final String state;
    private final long deadline;

    ChatGPTListener(String state, int timeoutMs) throws IOException {
        if (!state.matches("[A-Za-z0-9_-]{43}")) throw new IllegalArgumentException();
        this.state = state;
        deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMs);
        server = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"));
    }

    String redirect() { return "http://" + host() + "/auth/callback"; }
    private String host() { return "127.0.0.1:" + server.getLocalPort(); }
    @Override public void close() throws IOException { server.close(); }

    private int remaining() throws SocketTimeoutException {
        long ms = TimeUnit.NANOSECONDS.toMillis(deadline - System.nanoTime());
        if (ms <= 0) throw new SocketTimeoutException();
        return (int) ms;
    }

    Map<String,String> await() throws IOException {
        try {
            while (true) {
                server.setSoTimeout(remaining());
                try (Socket socket = server.accept()) {
                    if (!socket.getInetAddress().isLoopbackAddress()) continue;
                    Map<String,String> result = read(socket);
                    if (result != null) close();
                    String page = result == null ? "" : "<!doctype html><meta name=viewport content='width=device-width'>"
                            + "<title>Kinetic</title><p><a href='intent://chatgpt/return#Intent;scheme=kinetic;"
                            + "package=io.github.subterfugus.kinetic;end'>"
                            + "Return to Kinetic</a></p><p>You can close this tab.</p>";
                    String response = "HTTP/1.1 " + (result == null ? "400 Bad Request" : "200 OK")
                            + "\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer"
                            + "\r\nContent-Security-Policy: default-src 'none'; frame-ancestors 'none'\r\nConnection: close\r\n\r\n" + page;
                    try { socket.getOutputStream().write(response.getBytes(StandardCharsets.UTF_8)); }
                    catch (IOException ignored) { /* The browser may have left after delivering its code. */ }
                    if (result != null) return result;
                } catch (IllegalArgumentException | SocketTimeoutException ignored) {
                    // Malformed or idle local clients don't consume the return.
                } catch (java.net.SocketException reset) {
                    if (server.isClosed()) throw reset;
                }
            }
        } finally { close(); }
    }

    private Map<String,String> read(Socket socket) throws IOException {
        InputStream in = socket.getInputStream();
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        String target = null;
        boolean matched = false;
        for (int i = 0; i < 16384; i++) {
            int left = remaining();
            if (i % 128 == 0) socket.setSoTimeout(Math.min(1500, left));
            int c = in.read();
            if (c == -1) return null;
            if (c != '\n') { line.write(c); continue; }
            String text = line.toString("US-ASCII").trim();
            line.reset();
            if (target == null) {
                String[] parts = text.split(" ");
                if (parts.length != 3 || !parts[0].equals("GET") || !parts[1].startsWith("/auth/callback?")) return null;
                target = parts[1];
            } else if (text.isEmpty()) {
                if (!matched) return null;
                Map<String,String> values = new HashMap<>();
                for (String pair : URI.create(target).getRawQuery().split("&")) {
                    String[] p = pair.split("=", 2);
                    String key = URLDecoder.decode(p[0], "UTF-8");
                    if (!key.matches("state|code|error|client_id")) continue;
                    if (p.length != 2 || p[1].isEmpty() || values.containsKey(key)) return null;
                    values.put(key, URLDecoder.decode(p[1], "UTF-8"));
                }
                return state.equals(values.get("state")) && (values.containsKey("code") || values.containsKey("error")) ? values : null;
            } else if (text.regionMatches(true, 0, "Host:", 0, 5)) {
                if (matched || !text.substring(5).trim().equals(host())) return null;
                matched = true;
            }
        }
        return null;
    }
}
