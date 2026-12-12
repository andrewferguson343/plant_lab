# syntax=docker/dockerfile:1
# Build context is the repository root (see docker-compose.yml): the UI in web/ is built first and
# served by the API as static files.
FROM node:22-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY web/ ./
RUN npm run build

FROM eclipse-temurin:25-jdk-alpine AS build
WORKDIR /src/api
COPY api/.mvn/ .mvn/
COPY api/mvnw api/pom.xml ./
RUN chmod +x mvnw
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline
COPY api/src/ src/
COPY --from=web /src/api/src/main/resources/static/ src/main/resources/static/
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests \
 && cp target/plant-lab-api-*.jar /app.jar

FROM eclipse-temurin:25-jre-alpine
RUN addgroup -S plantlab && adduser -S plantlab -G plantlab
WORKDIR /app
COPY --from=build /app.jar app.jar
USER plantlab
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]
