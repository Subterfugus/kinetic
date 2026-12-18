package io.github.subterfugus.kinetic;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.junit.Test;
import static org.junit.Assert.*;

public class ExportTest {
    @Test
    public void closeFailureReachesTheSaveCallback() {
        ByteArrayOutputStream stream = new ByteArrayOutputStream() {
            @Override public void close() throws IOException {
                throw new IOException("Provider could not finish saving");
            }
        };
        IOException error = assertThrows(IOException.class, () -> KineticNativePlugin.Export.write(stream, "{}", false));
        assertEquals("Provider could not finish saving", error.getMessage());
    }

    @Test
    public void backupTextSurvivesACharacterSplitAcrossChunks() throws IOException {
        ByteArrayOutputStream stream = new ByteArrayOutputStream();
        String data = "x".repeat(65535) + "💪";
        KineticNativePlugin.Export.write(stream, data, false);
        assertArrayEquals(data.getBytes(StandardCharsets.UTF_8), stream.toByteArray());
    }
}
