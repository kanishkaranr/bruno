import styled from 'styled-components';

const StyledWrapper = styled.div`
  display: grid;
  grid-template-columns: minmax(8rem, 35%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 0.75rem;
  height: 100%;
  width: 100%;
`;

export default StyledWrapper;
