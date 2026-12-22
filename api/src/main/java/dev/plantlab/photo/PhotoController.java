package dev.plantlab.photo;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;

import dev.plantlab.common.ApiException;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import dev.plantlab.user.Me;

@RestController
@RequestMapping("/api/photos")
class PhotoController {

	private final PhotoService photos;

	PhotoController(PhotoService photos) {
		this.photos = photos;
	}

	/** Raw image bytes in the body. The type is detected from the bytes, not the header. */
	@PostMapping
	ResponseEntity<PhotoService.PhotoRef> upload(Me me, HttpServletRequest request) throws IOException {
		byte[] data;
		try (InputStream in = request.getInputStream()) {
			data = in.readNBytes(Math.toIntExact(photos.maxBytes() + 1));
		}
		if (data.length > photos.maxBytes()) {
			throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "Photo is larger than " + photos.maxBytes() + " bytes");
		}
		PhotoService.PhotoRef ref = photos.store(me.id(), data);
		return ResponseEntity.created(URI.create(ref.url())).body(ref);
	}

	@GetMapping("/{id}")
	ResponseEntity<byte[]> get(Me me, @PathVariable UUID id) {
		PhotoService.StoredPhoto photo = photos.find(me.id(), id).orElseThrow(() -> ApiException.notFound("Photo"));
		return ResponseEntity.ok()
			.contentType(MediaType.parseMediaType(photo.contentType()))
			.cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePrivate().immutable())
			.body(photo.data());
	}

}
