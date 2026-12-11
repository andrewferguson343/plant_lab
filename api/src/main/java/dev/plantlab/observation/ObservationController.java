package dev.plantlab.observation;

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
class ObservationController {

	private final ObservationService observations;

	ObservationController(ObservationService observations) {
		this.observations = observations;
	}

	@GetMapping("/experiments/{experimentId}/observations")
	List<Observation> list(@PathVariable UUID experimentId) {
		return observations.listByExperiment(experimentId);
	}

	@GetMapping("/observations/{id}")
	Observation get(@PathVariable UUID id) {
		return observations.find(id).orElseThrow(() -> ApiException.notFound("Observation"));
	}

	@PutMapping("/observations/{id}")
	Observation put(@PathVariable UUID id, @Valid @RequestBody ObservationInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return observations.upsert(id, body, source);
	}

	@DeleteMapping("/observations/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		observations.delete(id, source);
	}

}
