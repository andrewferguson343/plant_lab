package dev.plantlab.stock;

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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class StockController {

	private final StockService stock;

	StockController(StockService stock) {
		this.stock = stock;
	}

	@GetMapping("/api/stock")
	List<Stock> list() {
		return stock.list();
	}

	@GetMapping("/api/stock/{id}")
	Stock get(@PathVariable UUID id) {
		return stock.find(id).orElseThrow(() -> ApiException.notFound("Inventory line"));
	}

	@PutMapping("/api/stock/{id}")
	Stock put(@PathVariable UUID id, @Valid @RequestBody StockInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return stock.upsert(id, body, source);
	}

	@DeleteMapping("/api/stock/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		stock.delete(id, source);
	}

	/** Returns the line the move belongs to, with its new count. */
	@PutMapping("/api/stock-moves/{id}")
	Stock putMove(@PathVariable UUID id, @Valid @RequestBody StockMoveInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return stock.upsertMove(id, body, source);
	}

	@DeleteMapping("/api/stock-moves/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deleteMove(@PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		stock.deleteMove(id, source);
	}

	/** Moves a plant group's plants into the inventory. Returns the line they went to. */
	@PutMapping("/api/groups/{groupId}/stock")
	Stock moveFromGroup(@PathVariable UUID groupId, @Valid @RequestBody GroupStockInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return stock.moveFromGroup(groupId, body, source);
	}

	@DeleteMapping("/api/groups/{groupId}/stock")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void undoMoveFromGroup(@PathVariable UUID groupId,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		stock.undoMoveFromGroup(groupId, source);
	}

}
