import styled from 'styled-components';

const StyledWrapper = styled.div`
  .field {
    border: ${(props) => props.theme.requestTabPanel.url.border};
    border-radius: ${(props) => props.theme.border.radius.base};
    background-color: ${(props) => props.theme.requestTabPanel.url.bg};
  }

  .muted {
    color: ${(props) => props.theme.colors.text.muted};
  }
`;

export default StyledWrapper;
