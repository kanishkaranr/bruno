import styled from 'styled-components';

const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  font-size: ${(props) => props.theme.font.size.base};

  .toolbar {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .reason,
  .error {
    color: ${(props) => props.theme.colors.text.danger};
  }

  .description,
  .hint,
  .empty {
    color: ${(props) => props.theme.colors.text.muted};
  }

  .field {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
    margin-bottom: 0.5rem;
    min-width: 0;
  }

  .label,
  legend {
    font-weight: 500;
  }

  .required {
    color: ${(props) => props.theme.colors.text.danger};
    margin-left: 0.125rem;
  }

  .control {
    width: 100%;
    padding: 0.35rem 0.6rem;
    border: solid 1px ${(props) => props.theme.input.border};
    border-radius: ${(props) => props.theme.border.radius.sm};
    background-color: ${(props) => props.theme.input.bg};
  }

  .control:focus {
    outline: none;
    border-color: ${(props) => props.theme.input.focusBorder};
  }

  .checkbox-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .group {
    border: solid 1px ${(props) => props.theme.input.border};
    border-radius: ${(props) => props.theme.border.radius.sm};
    padding: 0.5rem 0.75rem;
  }

  .row {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
  }

  .add-button {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    color: ${(props) => props.theme.textLink};
  }

  .icon-button {
    margin-top: 1.5rem;
    color: ${(props) => props.theme.colors.text.muted};
  }

  .mcp-code {
    display: flex;
    height: 12rem;
    border: solid 1px ${(props) => props.theme.input.border};
  }
`;

export default Wrapper;
