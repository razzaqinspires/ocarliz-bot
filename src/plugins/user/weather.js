export default {
  name: 'weather', aliases: ['cuaca'], category: 'SYSTEM', usage: '[refresh]', description: 'Mengambil kondisi cuaca aktual melalui Open-Meteo tanpa API key.', capabilities: ['network'], complexity: 2,
  async execute(ctx) {
    const weather = await ctx.app.weather.current({ force: ctx.args[0] === 'refresh' });
    await ctx.reply(`*CUACA ${weather.location.toUpperCase()}*\nSuhu: ${weather.temperature}°C\nTerasa: ${weather.feelsLike}°C\nKelembapan: ${weather.humidity}%\nCurah hujan: ${weather.precipitation} mm\nAngin: ${weather.windSpeed} km/j\nWaktu data: ${weather.time}\nSumber: ${weather.source}`);
  }
};
