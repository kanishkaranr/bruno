import React, { useState } from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpArgumentForm from './index';

jest.mock('components/CodeEditor', () => ({ value, onEdit, collection, item }) => (
  <textarea
    data-testid="code-editor"
    data-collection={collection?.uid}
    data-item={item?.uid}
    value={value}
    onChange={(event) => onEdit(event.target.value)}
  />
));

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector({ app: { preferences: {} } })
}));

const object = (properties, required) => ({ type: 'object', properties, required });

const renderForm = (schema, initialValue = '', props = {}) => {
  const onChange = jest.fn();
  const Controlled = () => {
    const [value, setValue] = useState(initialValue);
    return (
      <McpArgumentForm
        {...props}
        schema={schema}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  };
  render(
    <ThemeProvider>
      <Controlled />
    </ThemeProvider>
  );
  return onChange;
};

const field = (path) => screen.getByTestId(`mcp-field-${path}`);
const type = (path, text) => fireEvent.change(field(path), { target: { value: text } });
const lastValue = (onChange) => onChange.mock.calls.at(-1)[0];

describe('McpArgumentForm', () => {
  it('writes typed text as formatted JSON', () => {
    const onChange = renderForm(object({ id: { type: 'string' } }));

    type('id', '7');

    expect(lastValue(onChange)).toBe('{\n  "id": "7"\n}');
  });

  it('removes a field that is emptied', () => {
    const onChange = renderForm(object({ id: { type: 'string' } }), '{"id": "7"}');

    type('id', '');

    expect(lastValue(onChange)).toBe('{}');
  });

  it.each(['1.05', '-3', '0.10'])('lets a number be typed one character at a time: %s', (text) => {
    const onChange = renderForm(object({ n: { type: 'number' } }));

    for (let length = 1; length <= text.length; length++) type('n', text.slice(0, length));

    expect(field('n')).toHaveValue(text);
    expect(JSON.parse(lastValue(onChange)).n).toBe(Number(text));
  });

  it('keeps the form while a number field holds text that is not a number', () => {
    const onChange = renderForm(object({ n: { type: 'integer' } }));

    type('n', 'abc');

    expect(field('n')).toHaveValue('abc');
    expect(lastValue(onChange)).toBe('{\n  "n": "abc"\n}');
  });

  it('writes a variable in a number field without quotes', () => {
    const onChange = renderForm(object({ n: { type: 'integer' } }));

    type('n', '{{count}}');

    expect(lastValue(onChange)).toBe('{\n  "n": {{count}}\n}');
    expect(field('n')).toHaveValue('{{count}}');
  });

  it('leaves a boolean out until it is clicked', () => {
    const onChange = renderForm(object({ force: { type: 'boolean' } }));

    expect(field('force')).not.toBeChecked();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(field('force'));

    expect(lastValue(onChange)).toBe('{\n  "force": true\n}');
  });

  it('offers enum values in a dropdown', () => {
    const onChange = renderForm(object({ order: { type: 'string', enum: ['asc', 'desc'] } }));

    expect(within(field('order')).getAllByRole('option').map((option) => option.textContent)).toEqual(['—', 'asc', 'desc']);
    type('order', 'desc');

    expect(lastValue(onChange)).toBe('{\n  "order": "desc"\n}');
  });

  it('adds, edits and removes list rows', () => {
    const onChange = renderForm(object({ tags: { type: 'array', items: { type: 'string' } } }));

    fireEvent.click(screen.getByTestId('mcp-field-tags-add'));
    fireEvent.click(screen.getByTestId('mcp-field-tags-add'));
    type('tags.0', 'a');
    type('tags.1', 'b');
    expect(JSON.parse(lastValue(onChange))).toEqual({ tags: ['a', 'b'] });

    type('tags.1', '');
    expect(field('tags.1')).toHaveValue('');
    fireEvent.click(screen.getByTestId('mcp-field-tags-remove-0'));

    expect(JSON.parse(lastValue(onChange))).toEqual({ tags: [''] });
  });

  it('groups a nested object', () => {
    const onChange = renderForm(object({ user: object({ name: { type: 'string' } }) }));

    expect(field('user').tagName).toBe('FIELDSET');
    type('user.name', 'Ada');

    expect(JSON.parse(lastValue(onChange))).toEqual({ user: { name: 'Ada' } });
  });

  it('shows a default as a hint without sending it', () => {
    const onChange = renderForm(object({ limit: { type: 'integer', default: 20 }, q: { type: 'string' } }));

    expect(field('limit')).toHaveAttribute('placeholder', '20');
    type('q', 'x');

    expect(JSON.parse(lastValue(onChange))).toEqual({ q: 'x' });
  });

  it('marks a required field that is empty without blocking anything', () => {
    renderForm(object({ id: { type: 'string', description: 'Order id' } }, ['id']));

    expect(field('id')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Order id')).toBeInTheDocument();
    type('id', '1');
    expect(field('id')).toHaveAttribute('aria-invalid', 'false');
  });

  it('shows the same arguments as text in the JSON view', () => {
    const onChange = renderForm(object({ id: { type: 'string' } }), '{"id": "7"}');

    fireEvent.click(screen.getByTestId('mcp-view-json'));
    expect(screen.getByTestId('code-editor')).toHaveValue('{"id": "7"}');
    fireEvent.change(screen.getByTestId('code-editor'), { target: { value: '{"id": "8"}' } });
    expect(lastValue(onChange)).toBe('{"id": "8"}');

    fireEvent.click(screen.getByTestId('mcp-view-form'));
    expect(field('id')).toHaveValue('8');
  });

  it.each([
    ['a key the tool does not declare', '{"other": 1}', /"other" is not in the tool's schema/],
    ['broken JSON', '{"id":', /JSON/]
  ])('stays in the JSON view and says why for %s', (_, text, reason) => {
    renderForm(object({ id: { type: 'string' } }), text);

    expect(screen.getByTestId('code-editor')).toHaveValue(text);
    expect(screen.getByRole('status')).toHaveTextContent(reason);
    fireEvent.click(screen.getByTestId('mcp-view-form'));
    expect(screen.getByTestId('code-editor')).toBeInTheDocument();
  });

  it('does not switch views while JSON is being typed', () => {
    renderForm(object({ id: { type: 'string' } }), '{"id":');

    fireEvent.change(screen.getByTestId('code-editor'), { target: { value: '{"id": "1"}' } });

    expect(screen.getByTestId('code-editor')).toHaveValue('{"id": "1"}');
  });

  it('edits a field the form cannot represent as its own JSON', () => {
    const onChange = renderForm(object({ filter: { anyOf: [{ type: 'string' }, { type: 'object' }] } }));
    const editor = within(field('filter')).getByTestId('code-editor');

    fireEvent.change(editor, { target: { value: '{"a":' } });
    expect(editor).toHaveValue('{"a":');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: '{"a": 1}' } });

    expect(JSON.parse(lastValue(onChange))).toEqual({ filter: { a: 1 } });
    expect(editor).toHaveValue('{"a": 1}');
  });

  it('keeps unfinished text out of the row that moves up when a row is removed', () => {
    renderForm(object({ list: { type: 'array', items: {} } }), '{"list": [1, 2]}');
    const editorIn = (path) => within(field(path)).getByTestId('code-editor');

    fireEvent.change(editorIn('list.0'), { target: { value: '{"broken"' } });
    fireEvent.click(screen.getByTestId('mcp-field-list-remove-0'));

    expect(editorIn('list.0').value).toBe('2');
  });

  it('keeps a JSON list row while its text is being retyped', () => {
    renderForm(object({ list: { type: 'array', items: {} } }), '{"list": [1]}');

    fireEvent.change(within(field('list.0')).getByTestId('code-editor'), { target: { value: '' } });

    expect(within(field('list.0')).getByTestId('code-editor').value).toBe('');
  });

  it('edits as JSON, and says why, when the schema is not known', () => {
    renderForm(undefined, '{"id": 1}');

    expect(screen.getByTestId('code-editor').value).toBe('{"id": 1}');
    expect(screen.getByRole('status')).toHaveTextContent('The schema is not available, so arguments are edited as JSON');
  });

  it.each([
    ['the JSON view', undefined],
    ['a JSON box', object({ filter: {} })]
  ])('gives %s the collection and item its variables come from', (_, schema) => {
    renderForm(schema, '', { collection: { uid: 'col1' }, item: { uid: 'item1' } });

    expect(screen.getByTestId('code-editor').dataset).toMatchObject({ collection: 'col1', item: 'item1' });
  });

  it('says so when there are no arguments', () => {
    renderForm(object({}));

    expect(screen.getByText('No arguments to fill in')).toBeInTheDocument();
  });

  it('shows a form built by the caller, for what has no schema', () => {
    const model = { path: [], label: '', kind: 'object', required: true, children: [{ path: ['id'], label: 'id', kind: 'string', required: false }] };
    const onChange = renderForm(undefined, '', { model });

    type('id', '7');

    expect(JSON.parse(lastValue(onChange))).toEqual({ id: '7' });
  });
});
