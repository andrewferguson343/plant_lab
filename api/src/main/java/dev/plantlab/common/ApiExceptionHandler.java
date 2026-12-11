package dev.plantlab.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Turns errors into problem JSON. Bean-validation failures (400) come from the base class.
 */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

	private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

	@ExceptionHandler(ApiException.class)
	ProblemDetail handleApi(ApiException ex) {
		return ProblemDetail.forStatusAndDetail(ex.status(), ex.getMessage());
	}

	/** Malformed or mistyped JSON: say what Jackson objected to instead of "Failed to read request". */
	@Override
	protected ResponseEntity<Object> handleHttpMessageNotReadable(HttpMessageNotReadableException ex,
			HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		String cause = ex.getMostSpecificCause().getMessage();
		String detail = cause == null ? "Malformed JSON" : "Malformed JSON: " + cause.lines().findFirst().orElse("");
		return handleExceptionInternal(ex, ProblemDetail.forStatusAndDetail(status, detail), headers, status, request);
	}

	/** A CHECK, FK or unique constraint said no: the database is the last line of validation. */
	@ExceptionHandler(DataIntegrityViolationException.class)
	ProblemDetail handleIntegrity(DataIntegrityViolationException ex) {
		log.debug("Constraint violation", ex);
		String cause = ex.getMostSpecificCause().getMessage();
		return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
				"Rejected by the database: " + (cause == null ? "constraint violation" : cause.lines().findFirst().orElse("")));
	}

}
