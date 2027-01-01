# Blood command plugins

Put `.blood` source files here. Set `BLOOD_BIN` to the installed Blood CLI executable (default: `blood`). The loader starts an isolated `blood run <file>` process for each command.

Protocol v1 sends one JSON request to stdin and expects one JSON response on stdout:
`{"protocol":"ocarliz.blood-command.v1","requestId":"<same-id>","reply":"Text"}`.
Echo protocol and requestId exactly. Send compiler diagnostics to stderr. Timeout defaults to 8 seconds; stdout and stderr are capped at 64 KiB.

Metadata must appear in a block in the first 32 lines:
```blood
/*
blood-command
name: example
aliases: ex, sample
category: SYSTEM
description: Example command
usage: .example
ownerOnly: false
adminOnly: false
groupOnly: false
hidden: false
*/
```

JavaScript commands win name/alias collisions. Blood adapters use JavaScript authorization, cooldown, energy, logging and WhatsApp reply delivery. Protocol v1 grants no direct socket, database, filesystem or credential access. This loader does not install Blood; verify that your Blood release supports `blood run <file>` before using it.
