import styled from 'styled-components';

const StyledWrapper = styled.div`
  dt {
    color: ${(props) => props.theme.colors.text.muted};
  }

  code,
  td {
    font-family: monospace;
    word-break: break-all;
    white-space: pre-wrap;
  }

  .muted {
    color: ${(props) => props.theme.colors.text.muted};
  }
`;

export default StyledWrapper;
