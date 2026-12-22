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
import dev.plantlab.user.Me;

@RestController
class StockController {

	private final StockService stock;

	StockController(StockService stock) {
		this.stock = stock;
	}

	@GetMapping("/api/stock")
	List<Stock> list(Me me) {
		return stock.list(me.id());
	}

	@GetMapping("/api/stock/{id}")
	Stock get(Me me, @PathVariable UUID id) {
		return stock.find(me.id(), id).orElseThrow(() -> ApiException.notFound("Inventory line"));
	}

	@PutMapping("/api/stock/{id}")
	Stock put(Me me, @PathVariable UUID id, @Valid @RequestBody StockInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return stock.upsert(me.id(), id, body, source);
	}

	@DeleteMapping("/api/stock/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(Me me, @PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		stock.delete(me.id(), id, source);
	}

	/** Returns the line the move belongs to, with its new count. */
	@PutMapping("/api/stock-moves/{id}")
	Stock putMove(Me me, @PathVariable UUID id, @Valid @RequestBody StockMoveInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return stock.upsertMove(me.id(), id, body, source);
	}

	@DeleteMapping("/api/stock-moves/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deleteMove(Me me, @PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		stock.deleteMove(me.id(), id, source);
	}

	/** Moves a plant group's plants into the inventory. Returns the line they went to. */
	@PutMapping("/api/groups/{groupId}/stock")
	Stock moveFromGroup(Me me, @PathVariable UUID groupId, @Valid @RequestBody GroupStockInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return stock.moveFromGroup(me.id(), groupId, body, source);
	}

	@DeleteMapping("/api/groups/{groupId}/stock")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void undoMoveFromGroup(Me me, @PathVariable UUID groupId,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		stock.undoMoveFromGroup(me.id(), groupId, source);
	}

}
