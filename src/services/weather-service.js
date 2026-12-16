export class WeatherService {
  constructor(config, logger) { this.config = config; this.logger = logger; this.cache = null; this.cacheAt = 0; }
  async current({ force = false } = {}) {
    if (!force && this.cache && Date.now() - this.cacheAt < 10 * 60 * 1000) return this.cache;
    const { latitude, longitude, location } = this.config.weather;
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m', timezone: this.config.timezone }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Open-Meteo responded ${response.status}`);
    const body = await response.json();
    const current = body.current || {};
    this.cache = {
      location,
      temperature: current.temperature_2m,
      feelsLike: current.apparent_temperature,
      humidity: current.relative_humidity_2m,
      precipitation: current.precipitation,
      windSpeed: current.wind_speed_10m,
      weatherCode: current.weather_code,
      isDay: Boolean(current.is_day),
      time: current.time,
      source: 'Open-Meteo'
    };
    this.cacheAt = Date.now();
    return this.cache;
  }
}
