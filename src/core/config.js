import 'dotenv/config';
import { z } from 'zod';
import os from 'node:os';
import path from 'node:path';
import appSettings from '../../config.js';
const envSchema=z.object({
 BOT_NAME:z.string().default('Ocarliz BOT'), OWNER_NAME:z.string().default('Arifi Razzaq'), OWNER_NUMBERS:z.string().default('6283193905842'),
 TIMEZONE:z.string().default('Asia/Jakarta'), PAIRING_NUMBER:z.string().default(''), SESSION_IDS:z.string().default('primary'), AUTH_DIR:z.string().default('./sessions'),
 HOST:z.string().default('0.0.0.0'), PORT:z.coerce.number().int().min(1).max(65535).default(3000), PUBLIC_BASE_URL:z.string().url().default('http://localhost:3000'),
 AI_BASE_URL:z.string().url().default('http://127.0.0.1:8787'), AI_API_TOKEN:z.string().default(''), AI_ENABLED:z.string().default('true'), AI_RETRIES:z.coerce.number().int().min(0).max(2).default(1), AI_CIRCUIT_THRESHOLD:z.coerce.number().int().min(1).max(10).default(3), AI_CIRCUIT_RESET_MS:z.coerce.number().int().min(1000).max(300000).default(15000), AI_TIMEOUT_MS:z.coerce.number().int().min(1000).max(180000).default(45000),
 WEATHER_LATITUDE:z.coerce.number().min(-90).max(90).default(3.5952), WEATHER_LONGITUDE:z.coerce.number().min(-180).max(180).default(98.6722), WEATHER_LOCATION:z.string().default('Medan'),
 DATA_DIR:z.string().default('./data'), ARCHIVE_THRESHOLD_BYTES:z.coerce.number().int().min(1048576).default(1024**3), WORKER_COUNT:z.coerce.number().int().min(1).max(16).default(Math.max(1,Math.min(4,os.availableParallelism?.()??os.cpus().length))), CHECKPOINT_EVERY:z.coerce.number().int().min(10).max(10000).default(100),
 ENABLE_SPEEDTEST:z.string().default('true'), ENABLE_SYSTEMINFORMATION:z.string().default('true'), AUTO_REACTION:z.string().default('false'), DEFAULT_GROUP_MUTED:z.string().default('true'), WELCOME_DEFAULT:z.string().default('true')
}).passthrough();
const parsed=envSchema.safeParse(process.env); if(!parsed.success) throw new Error(`Invalid configuration: ${parsed.error.issues.map(x=>x.path.join('.')+': '+x.message).join('; ')}`);
const raw=parsed.data, bool=v=>String(v).toLowerCase()==='true', resolve=v=>path.resolve(v);
export const config=Object.freeze({
 botName:raw.BOT_NAME,ownerName:raw.OWNER_NAME,ownerNumbers:raw.OWNER_NUMBERS.split(',').map(x=>x.replace(/\D/g,'')).filter(Boolean),prefix:appSettings.prefixes[0],prefixes:appSettings.prefixes,timezone:raw.TIMEZONE,pairingNumber:raw.PAIRING_NUMBER.replace(/\D/g,''),sessionIds:[...new Set(raw.SESSION_IDS.split(',').map(x=>x.trim()).filter(Boolean))],authDir:resolve(raw.AUTH_DIR),host:raw.HOST,port:raw.PORT,publicBaseUrl:raw.PUBLIC_BASE_URL.replace(/\/$/,''),
 ai:{enabled:bool(raw.AI_ENABLED),baseUrl:raw.AI_BASE_URL.replace(/\/$/,''),apiToken:raw.AI_API_TOKEN,timeoutMs:raw.AI_TIMEOUT_MS,retries:raw.AI_RETRIES,circuitThreshold:raw.AI_CIRCUIT_THRESHOLD,circuitResetMs:raw.AI_CIRCUIT_RESET_MS},
 weather:{latitude:raw.WEATHER_LATITUDE,longitude:raw.WEATHER_LONGITUDE,location:raw.WEATHER_LOCATION},dataDir:resolve(raw.DATA_DIR),archiveThresholdBytes:raw.ARCHIVE_THRESHOLD_BYTES,workerCount:raw.WORKER_COUNT,checkpointEvery:raw.CHECKPOINT_EVERY,speedtestEnabled:bool(raw.ENABLE_SPEEDTEST),systemInformationEnabled:bool(raw.ENABLE_SYSTEMINFORMATION),autoReactionDefault:bool(raw.AUTO_REACTION),defaultGroupMuted:bool(raw.DEFAULT_GROUP_MUTED),welcomeDefault:bool(raw.WELCOME_DEFAULT)
});
