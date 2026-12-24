export function parseFormula(formula, { hydratedSalt = false } = {}) {
  try {
    if (typeof formula !== 'string' || !formula.trim()) throw new SyntaxError('MISSING_FORMULA');
    let text = formula.trim();
    if (text.startsWith('-') && text.endsWith('-')) text = text.slice(1, -1);
    if (text.includes('.')) {
      const parts = text.split('.');
      if (!hydratedSalt || parts.length !== 2 || !/^\d*H2O$/.test(parts[1])) throw new SyntaxError('AMBIGUOUS_PERIOD_SYNTAX');
      text = parts.join('·');
    }
    const total = {};
    for (const part of text.split('·')) {
      const tokens = part.match(/[A-Z][a-z]?|[1-9]\d*|[()[\]]/g);
      if (!tokens?.length || tokens.join('') !== part) throw new SyntaxError('UNSUPPORTED_FORMULA_SYNTAX');
      let position = 0;
      const multiplier = () => {
        const value = /^\d+$/.test(tokens[position] ?? '') ? Number(tokens[position++]) : 1;
        if (!Number.isSafeInteger(value)) throw new SyntaxError('UNSUPPORTED_FORMULA_COUNT');
        return value;
      };
      const leading = multiplier();
      const group = closing => {
        const counts = {};
        while (position < tokens.length && tokens[position] !== closing) {
          const token = tokens[position++];
          let atoms;
          if (token === '(' || token === '[') atoms = group(token === '(' ? ')' : ']');
          else if (/^[A-Z][a-z]?$/.test(token)) atoms = { [token]: 1 };
          else throw new SyntaxError('UNSUPPORTED_FORMULA_SYNTAX');
          const factor = multiplier();
          for (const [symbol, count] of Object.entries(atoms)) {
            counts[symbol] = (counts[symbol] ?? 0) + count * factor;
            if (!Number.isSafeInteger(counts[symbol])) throw new SyntaxError('UNSUPPORTED_FORMULA_COUNT');
          }
        }
        if (closing && tokens[position++] !== closing || !Object.keys(counts).length) throw new SyntaxError('UNBALANCED_OR_EMPTY_FORMULA_GROUP');
        return counts;
      };
      for (const [symbol, count] of Object.entries(group(''))) {
        total[symbol] = (total[symbol] ?? 0) + count * leading;
        if (!Number.isSafeInteger(total[symbol])) throw new SyntaxError('UNSUPPORTED_FORMULA_COUNT');
      }
    }
    return { status: 'PARSED', elements: total };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { status: 'UNQUALIFIED', code: error.message, elements: null };
  }
}
