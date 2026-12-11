package dev.plantlab.photo;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;

/** Identifies an image by its magic bytes. The client's Content-Type header is never trusted. */
public final class ImageType {

	private static final byte[] PNG = { (byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a };

	private ImageType() {
	}

	public static Optional<String> sniff(byte[] b) {
		if (b.length < 12) {
			return Optional.empty();
		}
		if ((b[0] & 0xff) == 0xff && (b[1] & 0xff) == 0xd8 && (b[2] & 0xff) == 0xff) {
			return Optional.of("image/jpeg");
		}
		if (Arrays.equals(b, 0, 8, PNG, 0, 8)) {
			return Optional.of("image/png");
		}
		if (ascii(b, 0, 4).equals("GIF8")) {
			return Optional.of("image/gif");
		}
		if (ascii(b, 0, 4).equals("RIFF") && ascii(b, 8, 12).equals("WEBP")) {
			return Optional.of("image/webp");
		}
		return Optional.empty();
	}

	private static String ascii(byte[] b, int from, int to) {
		return new String(b, from, to - from, StandardCharsets.ISO_8859_1);
	}

}
