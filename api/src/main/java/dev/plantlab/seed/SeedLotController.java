package dev.plantlab.seed;

import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;

import dev.plantlab.common.ApiException;
import dev.plantlab.config.RequestGuardFilter;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/seed-lots")
class SeedLotController {

	private final SeedLotService lots;

	SeedLotController(SeedLotService lots) {
		this.lots = lots;
	}

	@GetMapping
	List<SeedLot> list() {
		return lots.list();
	}

	@GetMapping("/{id}")
	SeedLot get(@PathVariable UUID id) {
		return lots.find(id).orElseThrow(() -> ApiException.notFound("Seed lot"));
	}

	@PutMapping("/{id}")
	SeedLot put(@PathVariable UUID id, @Valid @RequestBody SeedLotInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return lots.upsert(id, body, source);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		lots.delete(id, source);
	}

}
