package dev.plantlab.user;

import org.springframework.core.MethodParameter;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import dev.plantlab.common.ApiException;

/** Fills a controller's {@link Me} parameter from the session. */
public class MeResolver implements HandlerMethodArgumentResolver {

	@Override
	public boolean supportsParameter(MethodParameter parameter) {
		return parameter.getParameterType() == Me.class;
	}

	@Override
	public Me resolveArgument(MethodParameter parameter, ModelAndViewContainer mav, NativeWebRequest request,
			WebDataBinderFactory binders) {
		Me me = LabPrincipals.me(SecurityContextHolder.getContext().getAuthentication());
		if (me == null) {
			// security config keeps anonymous requests away from /api/**; this is the backstop
			throw ApiException.unauthorized("Sign in first.");
		}
		return me;
	}

}
