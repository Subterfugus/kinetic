package io.github.subterfugus.kinetic;

import org.junit.Test;
import static org.junit.Assert.*;
import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.FutureTask;

public class ChatGPTListenerTest {
    private static final String STATE = "0123456789012345678901234567890123456789123";
    private static String send(URI redirect, String method, String path, String host) throws Exception {
        try (Socket socket = new Socket(redirect.getHost(), redirect.getPort())) {
            socket.setSoTimeout(2000);
            socket.getOutputStream().write((method + " " + path + " HTTP/1.1\r\nHost: " + host + "\r\n\r\n")
                    .getBytes(StandardCharsets.US_ASCII));
            return new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @Test public void onlyRealLoopbackStateOnce() throws Exception {
        try (ChatGPTListener l = new ChatGPTListener(STATE, 5000)) {
            URI u = URI.create(l.redirect());
            assertEquals("127.0.0.1", u.getHost());
            assertEquals("/auth/callback", u.getPath());
            String path = u.getPath() + "?code=private%2Bcode&client_id=client&state=" + STATE;
            FutureTask<Map<String,String>> f = new FutureTask<>(l::await);
            new Thread(f).start();
            for (String bad : new String[]{"/other", path + "x", path + "&state=" + STATE, path + "&code=another"})
                assertTrue(send(u, "GET", bad, u.getAuthority()).contains("400 Bad Request"));
            assertTrue(send(u, "GET", path, "example.com").contains("400 Bad Request"));
            assertTrue(send(u, "POST", path, u.getAuthority()).contains("400 Bad Request"));
            String page = send(u, "GET", path, u.getAuthority());
            assertTrue(page.contains("200 OK"));
            assertTrue(page.contains("no-store"));
            assertFalse(page.contains("private"));
            assertEquals("private+code", f.get().get("code"));
            assertEquals("client", f.get().get("client_id"));
            assertThrows(IOException.class, () -> send(u, "GET", path, u.getAuthority()));
        }
    }
    @Test public void timeoutClosesListener() throws Exception {
        try (ChatGPTListener l = new ChatGPTListener(STATE, 100)) {
            URI u = URI.create(l.redirect());
            assertThrows(SocketTimeoutException.class, l::await);
            assertThrows(IOException.class, () -> send(u, "GET", "/", u.getAuthority()));
        }
    }
}
