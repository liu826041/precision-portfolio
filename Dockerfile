# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS frontend
WORKDIR /repo
COPY frontend/package*.json frontend/
RUN npm --prefix frontend ci
COPY frontend/ frontend/
COPY contracts/ contracts/
RUN npm --prefix frontend test && npm --prefix frontend run build

FROM maven:3.9-eclipse-temurin-25 AS backend
WORKDIR /repo
COPY pom.xml .
COPY src/ src/
COPY contracts/ contracts/
COPY --from=frontend /repo/frontend/dist/ src/main/resources/static/
RUN mvn -B verify

FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=backend /repo/target/precision-portfolio-1.0.0.jar app.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
