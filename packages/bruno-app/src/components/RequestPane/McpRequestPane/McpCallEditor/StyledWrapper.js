import styled from 'styled-components';

const StyledWrapper = styled.div`
  height: 100%;
  overflow-y: auto;
  font-size: ${(props) => props.theme.font.size.base};

  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding-bottom: 0.5rem;
    background-color: ${(props) => props.theme.bg};
  }

  .heading {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 0.5rem;
    min-width: 0;
  }

  h3 {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .muted {
    color: ${(props) => props.theme.colors.text.muted};
  }

  .description {
    margin-bottom: 0.75rem;
    white-space: pre-wrap;
  }

  .uri {
    padding: 0.25rem 0.5rem;
    border: solid 1px ${(props) => props.theme.input.border};
    border-radius: ${(props) => props.theme.border.radius.sm};
    background-color: ${(props) => props.theme.input.bg};
  }

  .expanded {
    margin-top: 0.75rem;
    word-break: break-all;
  }
`;

export default StyledWrapper;
