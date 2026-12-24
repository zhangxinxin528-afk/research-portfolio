export class PhreeqcRuntime {
  constructor(module) { this.module = module; }

  stringCall(call, text) {
    const m = this.module, pointer = m._malloc(m.lengthBytesUTF8(text) + 1);
    try { m.stringToUTF8(text, pointer, m.lengthBytesUTF8(text) + 1); return call(pointer); }
    finally { m._free(pointer); }
  }

  run(databaseText, input) {
    const m = this.module, id = m._CreateIPhreeqc();
    if (id < 0) throw new Error('IPhreeqc instance creation failed.');
    const text = pointer => m.UTF8ToString(pointer);
    try {
      for (const method of ['SetOutputFileOn', 'SetLogFileOn', 'SetErrorFileOn', 'SetSelectedOutputFileOn', 'SetDumpFileOn']) m['_' + method](id, 0);
      m._SetDumpStringOn(id, 1);
      for (const [method, value] of [['LoadDatabaseString', databaseText], ['RunString', input]]) {
        const errors = this.stringCall(pointer => m['_' + method](id, pointer), value);
        if (errors) throw Object.assign(new Error(text(m._GetErrorString(id))), { nativeErrors: errors, nativeWarnings: text(m._GetWarningString(id)) });
      }
      const outputs = [];
      for (let n = 0; n < m._GetSelectedOutputCount(id); n++) {
        const number = m._GetNthSelectedOutputUserNumber(id, n);
        m._SetCurrentSelectedOutputUserNumber(id, number);
        const rows = [];
        for (let row = 0; row < m._GetSelectedOutputRowCount(id); row++) {
          const values = [];
          for (let column = 0; column < m._GetSelectedOutputColumnCount(id); column++) {
            const type = m._AuraReadCell(id, row, column);
            if (![0, 2, 3, 4].includes(type)) throw new Error(`IPhreeqc cell ${row}, ${column}: status ${type}.`);
            values.push(type === 4 ? text(m._AuraCellString()) : type === 0 ? null : m._AuraCellNumber());
          }
          rows.push(values);
        }
        outputs.push({ number, headings: rows[0] ?? [], rows: rows.slice(1) });
      }
      return { version: text(m._GetVersionString()), outputs,
        warnings: text(m._GetWarningString(id)), dump: text(m._GetDumpString(id)) };
    } finally { m._AuraClearCell(); m._DestroyIPhreeqc(id); }
  }
}
