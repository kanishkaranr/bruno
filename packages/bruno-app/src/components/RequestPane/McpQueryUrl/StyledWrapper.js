import styled from 'styled-components';

const StyledWrapper = styled.div`
  height: 2.1rem;

  .input-container {
    position: relative;
    background-color: ${(props) => props.theme.requestTabPanel.url.bg};
    border: ${(props) => props.theme.requestTabPanel.url.border};
    border-radius: ${(props) => props.theme.border.radius.base};
  }

  .method-mcp {
    color: ${(props) => props.theme.request.grpc};
  }

  .transport {
    margin-right: 0.75rem;
    white-space: nowrap;
  }

  .notice {
    color: ${(props) => props.theme.colors.text.warning};
    white-space: nowrap;
  }

  .connection-status-strip {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    height: 2px;
    background-color: ${(props) => props.theme.colors.text.green};
  }
`;

export default StyledWrapper;
