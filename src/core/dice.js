import crypto from 'node:crypto';

export function rollDice(formula) {
  const normalized = String(formula).trim().toLowerCase();
  const match = normalized.match(/^(\d+)?d(\d+)([+-]\d+)?$/);
  if (!match) {
    throw new Error(`Unsupported dice formula: ${formula}`);
  }

  const count = Number(match[1] || 1);
  const faces = Number(match[2]);
  const modifier = Number(match[3] || 0);

  if (count < 1 || count > 100) throw new Error('Dice count out of range');
  if (faces < 2 || faces > 1000) throw new Error('Dice faces out of range');

  const rolls = Array.from({ length: count }, () => crypto.randomInt(1, faces + 1));
  const subtotal = rolls.reduce((sum, value) => sum + value, 0);
  const total = subtotal + modifier;

  return {
    formula: normalized,
    count,
    faces,
    modifier,
    rolls,
    subtotal,
    total,
  };
}
