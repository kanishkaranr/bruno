import React, { useState } from 'react';
import Modal from 'components/Modal';
import Portal from 'components/Portal';

const McpCallTitleModal = ({ title, initialValue = '', onConfirm, onClose }) => {
  const [value, setValue] = useState(initialValue);
  const trimmed = value.trim();

  return (
    <Portal>
      <Modal
        size="sm"
        title={title}
        confirmText="Save"
        confirmDisabled={!trimmed}
        handleConfirm={() => onConfirm(trimmed)}
        handleCancel={onClose}
      >
        <label htmlFor="mcp-call-title" className="block font-medium mb-2">
          Name
        </label>
        <input
          id="mcp-call-title"
          data-testid="mcp-call-title"
          type="text"
          className="block textbox w-full"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </Modal>
    </Portal>
  );
};

export default McpCallTitleModal;
