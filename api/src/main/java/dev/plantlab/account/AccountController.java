package dev.plantlab.account;

import java.time.LocalDate;
import java.util.Map;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.user.Me;

/** The signed-in user's account. */
@RestController
class AccountController {

	private final AccountService accounts;

	AccountController(AccountService accounts) {
		this.accounts = accounts;
	}

	@GetMapping("/api/account")
	AccountService.Account get(Me me) {
		return accounts.get(me.id());
	}

	@PutMapping("/api/account")
	AccountService.Account put(Me me, @RequestBody AccountService.Settings body) {
		return accounts.update(me.id(), body);
	}

	/** The whole lab as one JSON file. */
	@GetMapping("/api/account/export")
	ResponseEntity<Map<String, Object>> export(Me me) {
		return ResponseEntity.ok()
			.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"seed-and-flask-" + LocalDate.now() + ".json\"")
			.body(accounts.export(me.id()));
	}

	/** Deletes the account and everything in the lab, for good, and signs out. */
	@DeleteMapping("/api/account")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(Me me, HttpServletRequest request) throws ServletException {
		accounts.delete(me.id());
		request.logout();
		var session = request.getSession(false);
		if (session != null) {
			session.invalidate();
		}
	}

}
