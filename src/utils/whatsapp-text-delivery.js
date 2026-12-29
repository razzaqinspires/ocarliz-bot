const SPLIT_PERCENTAGES = [90, 80, 70, 60, 50];
const MAX_SPLIT_DEPTH = 32;

function errorValues(error) {
  return [
    error?.code,
    error?.status,
    error?.statusCode,
    error?.output?.statusCode,
    error?.response?.status,
    error?.data?.status,
    error?.message,
    error?.data?.message,
    error?.response?.data?.message
  ].filter(value => value !== undefined && value !== null).map(String);
}

export function isWhatsAppTextLengthError(error) {
  const values = errorValues(error);
  if (values.some(value => Number(value) === 413)) return true;
  const signature = values.join(' ');
  return /ERR_(?:WA_)?(?:MESSAGE|TEXT|BODY)_TOO_(?:LONG|LARGE)|(?:message|text|payload|content|body).{0,60}(?:too long|too large|exceeds? (?:the )?(?:maximum|max|limit)|length limit|character limit)|(?:too long|too large).{0,60}(?:message|text|payload|content|body)|request entity too large|maximum message length|maximum text length|too many characters/i.test(signature);
}

/**
 * Split by a requested ratio while preferring a nearby line boundary, then a
 * whitespace boundary. Array.from keeps UTF-16 surrogate pairs intact.
 */
export function splitTextByPercentage(value, percentage) {
  const characters = Array.from(String(value ?? ''));
  if (characters.length < 2) return null;

  const ratio = Math.max(1, Math.min(99, Number(percentage) || 50));
  const target = Math.max(1, Math.min(characters.length - 1, Math.round(characters.length * ratio / 100)));
  const radius = Math.max(1, Math.floor(characters.length * 0.08));
  const start = Math.max(1, target - radius);
  const end = Math.min(characters.length - 1, target + radius);

  for (const predicate of [character => character === '\n', character => /\s/u.test(character)]) {
    let bestBoundary = -1;
    let bestDistance = Infinity;
    for (let index = start; index <= end; index++) {
      if (!predicate(characters[index - 1])) continue;
      const boundary = index;
      const distance = Math.abs(boundary - target);
      if (distance < bestDistance) {
        bestBoundary = boundary;
        bestDistance = distance;
      }
    }
    if (bestBoundary > 0 && bestBoundary < characters.length) {
      return [
        characters.slice(0, bestBoundary).join(''),
        characters.slice(bestBoundary).join('')
      ];
    }
  }

  return [
    characters.slice(0, target).join(''),
    characters.slice(target).join('')
  ];
}

/**
 * Send a complete WhatsApp text first. Only a confirmed text-size rejection
 * activates adaptive splitting: 90/10, 80/20, 70/30, 60/40, then 50/50.
 * If even the first half is rejected, both halves are recursively delivered.
 *
 * Other transport errors are never retried because delivery may be ambiguous.
 * The original message is quoted only on the first successfully delivered part.
 */
export async function sendTextWithAdaptiveSplit({ sock, chatId, text, message = null }) {
  if (typeof sock?.sendMessage !== 'function') {
    throw new TypeError('A WhatsApp socket with sendMessage() is required.');
  }

  const source = String(text ?? '');
  if (!source) return { sentMessages: 0, split: false };

  let sentMessages = 0;

  const sendOne = async segment => {
    const options = sentMessages === 0 && message ? { quoted: message } : {};
    await sock.sendMessage(chatId, { text: segment }, options);
    sentMessages += 1;
  };

  const deliver = async (segment, depth = 0, knownSizeError = null) => {
    let sizeError = knownSizeError;

    if (!sizeError) {
      try {
        await sendOne(segment);
        return;
      } catch (error) {
        if (!isWhatsAppTextLengthError(error)) throw error;
        sizeError = error;
      }
    }

    if (depth >= MAX_SPLIT_DEPTH) {
      throw sizeError || new Error('WhatsApp text could not be split within the safe recursion depth.');
    }

    for (const percentage of SPLIT_PERCENTAGES) {
      const parts = splitTextByPercentage(segment, percentage);
      if (!parts) break;

      try {
        await sendOne(parts[0]);
      } catch (error) {
        if (!isWhatsAppTextLengthError(error)) throw error;
        sizeError = error;
        continue;
      }

      await deliver(parts[1], depth + 1);
      return;
    }

    const halves = splitTextByPercentage(segment, 50);
    if (!halves) throw sizeError;
    await deliver(halves[0], depth + 1, sizeError);
    await deliver(halves[1], depth + 1);
  };

  await deliver(source);
  return { sentMessages, split: sentMessages > 1 };
}
