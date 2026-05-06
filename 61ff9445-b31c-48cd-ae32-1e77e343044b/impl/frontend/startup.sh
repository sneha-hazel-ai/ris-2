#!/bin/bash
set -e

echo "==================================="
echo "Starting Enterprise RIS Frontend"
echo "==================================="

# Check if we're in the correct directory
if [ ! -f "package.json" ]; then
  echo "Error: package.json not found. Please run this script from impl/frontend directory."
  exit 1
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
  echo "📦 Installing dependencies..."
  npm install
else
  echo "✓ Dependencies already installed"
fi

# Start the dev server on port 4200
echo ""
echo "🚀 Starting Vite dev server on port 4200..."
echo "   Frontend will be available at http://localhost:4200"
echo ""

npm run dev
