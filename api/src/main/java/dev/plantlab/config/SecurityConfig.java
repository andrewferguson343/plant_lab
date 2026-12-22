package dev.plantlab.config;

import java.util.ArrayList;
import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.HttpSessionOAuth2AuthorizedClientRepository;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.web.access.intercept.AuthorizationFilter;

import dev.plantlab.user.LabUserServices;
import dev.plantlab.user.UserService;
import dev.plantlab.user.MeResolver;

/**
 * Who may do what: the UI's files and {@code /api/session} are open; the rest of {@code /api/} needs a signed-in user
 * and answers 401 otherwise (the UI shows its sign-in screen). Sign-in is Google or GitHub, whichever has keys.
 *
 * <p>CSRF: no tokens. Every write to /api must carry the X-Client header ({@link RequestGuardFilter}), which a
 * cross-site page cannot send without a CORS preflight we never approve, and the session cookie is SameSite=Lax.
 */
@Configuration(proxyBeanMethods = false)
class SecurityConfig implements WebMvcConfigurer {

	private final RateLimiter rateLimiter;

	SecurityConfig(RateLimiter rateLimiter) {
		this.rateLimiter = rateLimiter;
	}

	@Override
	public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
		resolvers.add(new MeResolver());
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(rateLimiter).addPathPatterns("/api/**");
	}

	/** The providers with keys set, as OAuth2 client registrations. */
	@Bean
	LoginProviders loginProviders(PlantLabProperties properties) {
		PlantLabProperties.Login login = properties.login();
		List<ClientRegistration> list = new ArrayList<>();
		if (login.google().enabled()) {
			list.add(CommonOAuth2Provider.GOOGLE.getBuilder("google")
				.clientId(login.google().clientId())
				.clientSecret(login.google().clientSecret())
				.build());
		}
		if (login.github().enabled()) {
			list.add(CommonOAuth2Provider.GITHUB.getBuilder("github")
				.clientId(login.github().clientId())
				.clientSecret(login.github().clientSecret())
				.scope("read:user", "user:email")
				.build());
		}
		return new LoginProviders(List.copyOf(list));
	}

	@Bean
	SecurityFilterChain filterChain(HttpSecurity http, LoginProviders providers, LabUserServices users, JdbcClient jdbc) {
		http.csrf(csrf -> csrf.disable())
			.addFilterBefore(new AccountStatusFilter(jdbc), AuthorizationFilter.class)
			// caching stays as the app sets it (photos are immutable; pages revalidate)
			.headers(headers -> headers.cacheControl(cache -> cache.disable()))
			.authorizeHttpRequests(auth -> auth
				// /api/dev/login only exists in the dev profile
				.requestMatchers("/api/session", "/api/dev/login").permitAll()
				// public labs, read-only; a lab that isn't public answers 404
				.requestMatchers(HttpMethod.GET, "/api/u/**").permitAll()
				// anyone looking at a public lab can report it
				.requestMatchers(HttpMethod.POST, "/api/u/*/report").permitAll()
				.requestMatchers("/api/**").authenticated()
				.anyRequest().permitAll())
			.exceptionHandling(ex -> ex.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
			.logout(logout -> logout
				.logoutRequestMatcher(PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/logout"))
				.logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
			.httpBasic(basic -> basic.disable())
			.formLogin(form -> form.disable())
			.anonymous(Customizer.withDefaults());
		if (!providers.list().isEmpty()) {
			http.oauth2Login(oauth -> oauth
				.clientRegistrationRepository(new InMemoryClientRegistrationRepository(providers.list()))
				// the token is only needed for signing in; keep it with the session rather than in memory
				.authorizedClientRepository(new HttpSessionOAuth2AuthorizedClientRepository())
				.loginPage("/")
				.userInfoEndpoint(info -> info.oidcUserService(users.oidc()).userService(users.oauth2()))
				.defaultSuccessUrl("/", true)
				// back to the sign-in screen, which explains a refusal (suspended, signups closed)
				.failureHandler((request, response, ex) -> response.sendRedirect("/?signin="
						+ (ex instanceof OAuth2AuthenticationException o && UserService.SignInRefused.CODES.contains(o.getError().getErrorCode())
								? o.getError().getErrorCode() : "failed"))));
		}
		return http.build();
	}

	/** Sign-in providers with keys set, in the order the sign-in screen lists them. */
	public record LoginProviders(List<ClientRegistration> list) {
	}

}
