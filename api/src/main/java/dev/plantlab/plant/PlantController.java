package dev.plantlab.plant;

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
@RequestMapping("/api")
class PlantController {

	private final PlantService plants;

	PlantController(PlantService plants) {
		this.plants = plants;
	}

	@GetMapping("/experiments/{experimentId}/plants")
	List<Plant> list(@PathVariable UUID experimentId) {
		return plants.listByExperiment(experimentId);
	}

	@GetMapping("/plants")
	List<Plant> all() {
		return plants.listAll();
	}

	@GetMapping("/plants/{id}")
	Plant get(@PathVariable UUID id) {
		return plants.find(id).orElseThrow(() -> ApiException.notFound("Plant"));
	}

	@PutMapping("/plants/{id}")
	Plant put(@PathVariable UUID id, @Valid @RequestBody PlantInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return plants.upsert(id, body, source);
	}

	@DeleteMapping("/plants/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		plants.delete(id, source);
	}

}
