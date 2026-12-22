package dev.plantlab.account;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.common.ApiException;
import dev.plantlab.experiment.Experiment;
import dev.plantlab.experiment.ExperimentService;
import dev.plantlab.group.GroupService;
import dev.plantlab.group.TreatmentGroup;
import dev.plantlab.lineage.LineageService;
import dev.plantlab.observation.Observation;
import dev.plantlab.observation.ObservationService;
import dev.plantlab.photo.PhotoService;
import dev.plantlab.plant.Plant;
import dev.plantlab.plant.PlantService;
import dev.plantlab.seed.SeedLot;
import dev.plantlab.seed.SeedLotService;
import dev.plantlab.stock.Stock;
import dev.plantlab.stock.StockService;

/**
 * A lab its owner made public, read-only, for anyone: {@code /api/u/{handle}/...} mirrors the reads under
 * {@code /api/...}. Not tasks or the calendar, and never the owner's email. A handle whose lab isn't public is a 404,
 * the same as one that doesn't exist.
 */
@RestController
@RequestMapping("/api/u/{handle}")
class PublicLabController {

	public record Lab(String name, String handle) {
	}

	private final JdbcClient jdbc;
	private final ExperimentService experiments;
	private final GroupService groups;
	private final ObservationService observations;
	private final PlantService plants;
	private final SeedLotService lots;
	private final StockService stock;
	private final LineageService lineage;
	private final PhotoService photos;

	PublicLabController(JdbcClient jdbc, ExperimentService experiments, GroupService groups,
			ObservationService observations, PlantService plants, SeedLotService lots, StockService stock,
			LineageService lineage, PhotoService photos) {
		this.jdbc = jdbc;
		this.experiments = experiments;
		this.groups = groups;
		this.observations = observations;
		this.plants = plants;
		this.lots = lots;
		this.stock = stock;
		this.lineage = lineage;
		this.photos = photos;
	}

	private record Owner(UUID id, String name) {
	}

	private Owner owner(String handle) {
		return jdbc.sql("""
				SELECT id, name FROM app_user
				WHERE handle = lower(:h) AND public_lab AND NOT public_blocked AND suspended_at IS NULL
				""")
			.param("h", handle)
			.query((rs, n) -> new Owner(rs.getObject("id", UUID.class), rs.getString("name")))
			.optional()
			.orElseThrow(() -> ApiException.notFound("Lab"));
	}

	@GetMapping
	Lab lab(@PathVariable String handle) {
		Owner o = owner(handle);
		return new Lab(o.name(), handle.toLowerCase(java.util.Locale.ROOT));
	}

	@GetMapping("/experiments")
	List<Experiment> experiments(@PathVariable String handle) {
		return experiments.list(owner(handle).id());
	}

	@GetMapping("/experiments/{id}")
	Experiment experiment(@PathVariable String handle, @PathVariable UUID id) {
		return experiments.find(owner(handle).id(), id).orElseThrow(() -> ApiException.notFound("Experiment"));
	}

	@GetMapping("/experiments/{id}/groups")
	List<TreatmentGroup> groups(@PathVariable String handle, @PathVariable UUID id) {
		return groups.listByExperiment(owner(handle).id(), id);
	}

	@GetMapping("/experiments/{id}/plants")
	List<Plant> growPlants(@PathVariable String handle, @PathVariable UUID id) {
		return plants.listByExperiment(owner(handle).id(), id);
	}

	@GetMapping("/experiments/{id}/observations")
	List<Observation> log(@PathVariable String handle, @PathVariable UUID id) {
		return observations.listByExperiment(owner(handle).id(), id);
	}

	@GetMapping("/plants")
	List<Plant> plants(@PathVariable String handle) {
		return plants.listAll(owner(handle).id());
	}

	@GetMapping("/seed-lots")
	List<SeedLot> lots(@PathVariable String handle) {
		return lots.list(owner(handle).id());
	}

	@GetMapping("/stock")
	List<Stock> stock(@PathVariable String handle) {
		return stock.list(owner(handle).id());
	}

	@GetMapping("/stock/{id}")
	Stock stockLine(@PathVariable String handle, @PathVariable UUID id) {
		return stock.find(owner(handle).id(), id).orElseThrow(() -> ApiException.notFound("Inventory line"));
	}

	@GetMapping("/lineage/{type}/{id}")
	LineageService.Graph lineage(@PathVariable String handle, @PathVariable String type, @PathVariable UUID id) {
		return lineage.graph(owner(handle).id(), type, id);
	}

	@GetMapping("/photos/{id}")
	ResponseEntity<byte[]> photo(@PathVariable String handle, @PathVariable UUID id) {
		PhotoService.StoredPhoto photo = photos.find(owner(handle).id(), id).orElseThrow(() -> ApiException.notFound("Photo"));
		// not cached for long: a lab made private again should stop showing its photos
		return ResponseEntity.ok()
			.contentType(MediaType.parseMediaType(photo.contentType()))
			.cacheControl(CacheControl.maxAge(Duration.ofMinutes(10)).cachePublic())
			.body(photo.data());
	}

}
