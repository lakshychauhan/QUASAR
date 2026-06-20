module.exports = {
  apps: [
    {
      name: 'quasar2026',
      script: 'backend/server.js',
      instances: 'max',
      exec_mode: 'cluster',
      env_production: {
        NODE_ENV: 'production'
      },
      env_development: {
        NODE_ENV: 'development'
      },
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      error_file: 'backend/logs/pm2_error.log',
      out_file: 'backend/logs/pm2_out.log',
      merge_logs: true,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G'
    }
  ]
};
