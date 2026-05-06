#!/bin/bash
set -e

# Load environment variables if .env exists
if [ -f .env ]; then
    echo "Loading environment variables from .env..."
    set -a
    source .env
    set +a
else
    echo "No .env file found, using defaults from .env.example..."
    set -a
    source .env.example
    set +a
fi

echo "=========================================="
echo "RIS Core Backend Startup"
echo "=========================================="

# Wait for PostgreSQL to be ready (if infrastructure is running)
echo "Waiting for PostgreSQL at ${POSTGRES_HOST}:${POSTGRES_PORT}..."
for i in {1..30}; do
    if nc -z ${POSTGRES_HOST} ${POSTGRES_PORT} 2>/dev/null; then
        echo "✓ PostgreSQL is ready"
        break
    fi
    if [ $i -eq 30 ]; then
        echo "⚠ Warning: PostgreSQL not responding after 30 seconds"
        echo "  You may need to start infrastructure first:"
        echo "  docker-compose up -d"
        echo ""
        echo "Proceeding anyway (Liquibase will fail if DB is not available)..."
    fi
    sleep 1
done

echo ""
echo "Starting Spring Boot application..."
echo "  Server Port: ${SERVER_PORT}"
echo "  Database: ${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}"
echo "  Environment: ${APP_ENV}"
echo ""

# Change to ris-core directory and start Spring Boot
cd ris-core
exec mvn spring-boot:run
