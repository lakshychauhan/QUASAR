# Use the official Node.js 20 slim image for lightweight, reproducible builds
FROM node:20-slim

# Install SQLite3 system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    sqlite3 \
    && rm -rf /var/lib/apt/lists/*

# Set the working directory inside the container
WORKDIR /usr/src/app

# Copy package configurations
COPY package*.json ./

# Install project production dependencies
RUN npm ci --omit=dev

# Copy all source code and files
COPY . .

# Set default production environment variables
ENV NODE_ENV=production
ENV PORT=3000

# Expose the application port
EXPOSE 3000

# Health check to monitor application status
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/v1/health', r => process.exit(r.statusCode === 200 ? 0 : 1))"

# Run the application
CMD ["node", "backend/server.js"]
