import React, { useMemo, useState } from 'react';
import SegmentedControl from 'ui/SegmentedControl';
import { parseArguments, serializeArguments } from 'utils/mcp/arguments-text';
import { buildFormModel, canShowAsForm, setAtPath } from 'utils/mcp/schema-form';
import McpField, { McpJsonEditor, McpVariables } from './McpField';
import StyledWrapper from './StyledWrapper';

const VIEWS = [
  { 'value': 'form', 'label': 'Form', 'data-testid': 'mcp-view-form' },
  { 'value': 'json', 'label': 'JSON', 'data-testid': 'mcp-view-json' }
];

/**
 * Edits arguments stored as JSON text, as a form built from `schema` or as the text itself.
 * Give it a `key` per tool or saved call: the chosen view belongs to what is being edited.
 */
// `model` replaces the one built from `schema`, for arguments that have no schema.
const McpArgumentForm = ({ schema, model: givenModel, value, onChange, collection, item }) => {
  const model = useMemo(() => givenModel ?? buildFormModel(schema), [givenModel, schema]);
  const [preferredView, setPreferredView] = useState('form');
  const [formText, setFormText] = useState(null);
  const variables = useMemo(() => ({ collection, item }), [collection, item]);

  const parsed = parseArguments(value);
  const checkFit = () => {
    if (!parsed.ok) return { ok: false, reason: `Not valid JSON: ${parsed.reason}` };
    if (!schema && !givenModel) return { ok: false, reason: 'The schema is not available, so arguments are edited as JSON' };
    // What the form itself wrote stays editable there, even while a field holds unfinished input.
    return value === formText ? { ok: true } : canShowAsForm(model, parsed.value);
  };
  const fit = checkFit();
  const view = fit.ok ? preferredView : 'json';

  const changeFromForm = (path, next) => {
    const text = serializeArguments(setAtPath(parsed.value, path, next));
    setFormText(text);
    onChange(text);
  };

  const changeFromEditor = (text) => {
    setPreferredView('json');
    onChange(text);
  };

  return (
    <McpVariables.Provider value={variables}>
      <StyledWrapper>
        <div className="toolbar">
          <SegmentedControl value={view} onChange={setPreferredView} ariaLabel="Arguments view" items={VIEWS} />
          {!fit.ok && (
            <p className="reason" role="status">
              {fit.reason}
            </p>
          )}
        </div>

        {view === 'json' && <McpJsonEditor value={value} onEdit={changeFromEditor} />}

        {view === 'form' && model.children.length === 0 && <p className="empty">No arguments to fill in</p>}
        {view === 'form'
          && model.children.map((child) => (
            <McpField
              key={child.label}
              node={child}
              value={parsed.value[child.label]}
              path={[child.label]}
              onChange={changeFromForm}
            />
          ))}
      </StyledWrapper>
    </McpVariables.Provider>
  );
};

export default McpArgumentForm;
