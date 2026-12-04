import React, { createContext, useContext, useState } from 'react';
import get from 'lodash/get';
import { useSelector } from 'react-redux';
import { IconPlus, IconTrash } from '@tabler/icons';
import CodeEditor from 'components/CodeEditor';
import { useTheme } from 'providers/Theme';
import { Placeholder, parseArguments, serializeArguments } from 'utils/mcp/arguments-text';
import { coerceInput } from 'utils/mcp/schema-form';

/** The `{ collection, item }` whose variables the JSON editors highlight. */
export const McpVariables = createContext({});

export const McpJsonEditor = ({ value, onEdit }) => {
  const { collection, item } = useContext(McpVariables);
  const { displayedTheme } = useTheme();
  const preferences = useSelector((state) => state.app.preferences);

  return (
    <div className="mcp-code">
      <CodeEditor
        collection={collection}
        item={item}
        value={value}
        onEdit={onEdit}
        mode="application/json"
        theme={displayedTheme}
        font={get(preferences, 'font.codeFont', 'default')}
        fontSize={get(preferences, 'font.codeFontSize')}
        enableVariableHighlighting={true}
      />
    </div>
  );
};

const format = (value) => {
  if (value === undefined || value === null) return '';
  if (value instanceof Placeholder) return value.raw;
  return typeof value === 'object' ? serializeArguments(value) : String(value);
};

const isSameValue = (a, b) =>
  a instanceof Placeholder && b instanceof Placeholder ? a.raw === b.raw : Object.is(a, b);

const emptyElement = (node) => {
  if (node.kind === 'object') return {};
  if (node.kind === 'array') return [];
  if (node.kind === 'boolean') return false;
  if (node.kind === 'json') return null;
  return '';
};

// Text that is not valid yet stays in the box and leaves the stored value alone.
const McpJsonField = ({ value, blankValue, onChange }) => {
  const [draft, setDraft] = useState(null);
  const stored = value === undefined ? '' : serializeArguments(value);
  // A draft belongs to the value it was typed over, not to whatever row later takes its place.
  const text = draft && draft.stored === stored ? draft.text : value === blankValue ? '' : stored;
  const parsed = text.trim() ? parseArguments(text) : null;

  const edit = (typed) => {
    const result = typed.trim() ? parseArguments(typed) : { ok: true, value: blankValue };
    const next = result.ok ? result.value : value;

    setDraft({ text: typed, stored: next === undefined ? '' : serializeArguments(next) });
    if (result.ok) onChange(next);
  };

  return (
    <>
      <McpJsonEditor value={text} onEdit={edit} />
      {parsed && !parsed.ok && <p className="error">Not valid JSON: {parsed.reason}</p>}
    </>
  );
};

// A field of a form generated from a tool's input schema. `onChange(path, next)` reports an edit.
const McpField = ({ node, value, path, onChange }) => {
  // The characters typed, kept while they still stand for the stored value ('1.0' is stored as 1).
  const [typed, setTyped] = useState(null);

  const testId = `mcp-field-${path.join('.')}`;
  const isElement = typeof path[path.length - 1] === 'number';
  const isMissing = node.required && (value === undefined || value === '');
  const hint = node.default === undefined ? '' : format(node.default);
  const inputProps = { 'id': testId, 'data-testid': testId, 'aria-invalid': isMissing };
  const label = isElement ? `#${path[path.length - 1] + 1}` : node.label;

  const edit = (raw) => {
    const coerced = coerceInput(node, raw);
    // Emptying a list element must not remove the row being edited.
    const next = coerced === undefined && isElement ? '' : coerced;
    setTyped({ text: raw, value: next });
    onChange(path, next);
  };

  const heading = (
    <>
      {label}
      {node.required && !isElement && <span className="required">*</span>}
    </>
  );
  const description = node.description && <p className="description">{node.description}</p>;
  const isWholeVariable = value instanceof Placeholder && (node.kind === 'object' || node.kind === 'array');

  if (node.kind === 'json' || isWholeVariable) {
    return (
      <div className="field" data-testid={testId}>
        <span className="label">{heading}</span>
        {description}
        <McpJsonField
          value={value}
          onChange={(next) => onChange(path, next)}
          // Emptying a list element must not remove the row being edited.
          blankValue={isElement ? null : undefined}
        />
      </div>
    );
  }

  if (node.kind === 'object') {
    return (
      <fieldset className="group" data-testid={testId}>
        <legend>{heading}</legend>
        {description}
        {node.children.map((child) => (
          <McpField
            key={child.label}
            node={child}
            value={value?.[child.label]}
            path={[...path, child.label]}
            onChange={onChange}
          />
        ))}
      </fieldset>
    );
  }

  if (node.kind === 'array') {
    const elements = Array.isArray(value) ? value : [];

    return (
      <fieldset className="group" data-testid={testId}>
        <legend>{heading}</legend>
        {description}
        {elements.map((element, index) => (
          <div className="row" key={index}>
            <McpField node={node.item} value={element} path={[...path, index]} onChange={onChange} />
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove item ${index + 1}`}
              data-testid={`${testId}-remove-${index}`}
              onClick={() => onChange([...path, index], undefined)}
            >
              <IconTrash size={14} strokeWidth={1.5} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="add-button"
          data-testid={`${testId}-add`}
          onClick={() => onChange(path, [...elements, emptyElement(node.item)])}
        >
          <IconPlus size={14} strokeWidth={1.5} /> Add item
        </button>
      </fieldset>
    );
  }

  let control;
  if (node.kind === 'boolean') {
    control = (
      <div className="checkbox-row">
        <input
          {...inputProps}
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(path, event.target.checked)}
        />
        {value instanceof Placeholder && <span className="hint">{value.raw}</span>}
        {value === undefined && hint && <span className="hint">default: {hint}</span>}
      </div>
    );
  } else if (node.kind === 'enum') {
    const current = format(value);
    const options = node.options.map(String);

    control = (
      <select {...inputProps} className="control" value={current} onChange={(event) => edit(event.target.value)}>
        <option value="">{hint ? `— (default: ${hint})` : '—'}</option>
        {(current && !options.includes(current) ? [...options, current] : options).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  } else {
    control = (
      <input
        {...inputProps}
        type="text"
        className="control mousetrap"
        autoComplete="off"
        spellCheck={false}
        placeholder={hint}
        value={typed && isSameValue(typed.value, value) ? typed.text : format(value)}
        onChange={(event) => edit(event.target.value)}
      />
    );
  }

  return (
    <div className="field">
      <label className="label" htmlFor={testId}>
        {heading}
      </label>
      {description}
      {control}
    </div>
  );
};

export default McpField;
