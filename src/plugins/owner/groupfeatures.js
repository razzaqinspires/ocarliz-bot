export default {
  name: 'groupfeatures', aliases: ['groupconfig'], category: 'OWNER', usage: '[summary]', description: 'Menampilkan konfigurasi moderasi dan status mute grup ini.', groupOnly: true, ownerOnly: true, hidden: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    await ctx.reply(`*GROUP CONFIG*\nMute: ${ctx.group.botMuted}\nWelcome: ${ctx.group.welcome}\nAnti-link: ${ctx.group.antiLink}\nAnti-spam: ${ctx.group.antiSpam}\nAnti-badword: ${ctx.group.antiBadWord}\nParticipants cached: ${ctx.group.participantCount ?? ctx.group.participants?.length ?? 0}`);
  }
};
