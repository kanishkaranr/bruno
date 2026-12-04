import styled from 'styled-components';

const StyledWrapper = styled.div`
  font-size: ${(props) => props.theme.font.size.base};

  .tabs {
    margin-bottom: 0.75rem;
  }

  // A zero basis, not flex: 1: a percentage basis counts the content here, and the panel grows past
  // the window instead of scrolling.
  .content {
    flex: 1 1 0;
    min-height: 0;
    overflow: auto;
  }

  .muted {
    color: ${(props) => props.theme.colors.text.muted};
  }

  .error-message,
  .failed {
    color: ${(props) => props.theme.colors.text.danger};
  }

  .failed {
    font-weight: 600;
  }

  .notice {
    color: ${(props) => props.theme.colors.text.warning};
  }

  .link {
    color: ${(props) => props.theme.textLink};
  }

  .status,
  .message {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .message {
    width: 100%;
    padding: 0.2rem 0;
    text-align: left;
  }

  .time {
    margin-left: auto;
  }

  h4 {
    margin-top: 0.75rem;
    font-weight: 600;
  }

  img {
    max-width: 100%;
    margin-top: 0.5rem;
  }

  pre {
    margin-top: 0.5rem;
    white-space: pre-wrap;
    word-break: break-word;
  }
`;

export default StyledWrapper;
