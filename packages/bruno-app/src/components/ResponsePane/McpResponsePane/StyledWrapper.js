import styled from 'styled-components';

const StyledWrapper = styled.div`
  font-size: ${(props) => props.theme.font.size.base};

  .muted {
    color: ${(props) => props.theme.colors.text.muted};
  }

  .error-message {
    color: ${(props) => props.theme.colors.text.danger};
  }

  pre {
    margin-top: 0.5rem;
    white-space: pre-wrap;
    word-break: break-word;
  }
`;

export default StyledWrapper;
