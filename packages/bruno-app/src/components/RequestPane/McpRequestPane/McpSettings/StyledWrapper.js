import styled from 'styled-components';

const StyledWrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-width: 16rem;
  font-size: ${(props) => props.theme.font.size.base};

  label {
    font-weight: 500;
  }

  input {
    padding: 0.35rem 0.6rem;
    border: solid 1px ${(props) => props.theme.input.border};
    border-radius: ${(props) => props.theme.border.radius.sm};
    background-color: ${(props) => props.theme.input.bg};
  }

  input:focus {
    outline: none;
    border-color: ${(props) => props.theme.input.focusBorder};
  }

  p {
    color: ${(props) => props.theme.colors.text.muted};
  }
`;

export default StyledWrapper;
