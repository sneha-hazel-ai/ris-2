#!/bin/bash
set -e

echo "=========================================="
echo "RIS Database Initialization"
echo "=========================================="

# Load environment variables
if [ -f .env ]; then
    echo "Loading environment variables from .env..."
    set -a
    source .env
    set +a
else
    echo "Loading environment variables from .env.example..."
    set -a
    source .env.example
    set +a
fi

echo "Waiting for PostgreSQL at ${POSTGRES_HOST}:${POSTGRES_PORT}..."
for i in {1..60}; do
    if nc -z ${POSTGRES_HOST} ${POSTGRES_PORT} 2>/dev/null; then
        echo "✓ PostgreSQL is ready"
        break
    fi
    if [ $i -eq 60 ]; then
        echo "✗ PostgreSQL not responding after 60 seconds"
        exit 1
    fi
    sleep 1
done

echo ""
echo "✓ Database initialization complete"
echo "  PostgreSQL is running at ${POSTGRES_HOST}:${POSTGRES_PORT}"
echo "  Database: ${POSTGRES_DB}"
echo "  User: ${POSTGRES_USER}"
echo ""
