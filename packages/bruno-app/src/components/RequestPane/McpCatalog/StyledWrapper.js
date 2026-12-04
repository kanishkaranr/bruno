import styled from 'styled-components';

const StyledWrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  height: 100%;
  overflow-y: auto;
  padding-right: 0.5rem;
  border-right: solid 1px ${(props) => props.theme.input.border};
  font-size: ${(props) => props.theme.font.size.base};

  .search {
    width: 100%;
    padding: 0.35rem 0.6rem;
    border: solid 1px ${(props) => props.theme.input.border};
    border-radius: ${(props) => props.theme.border.radius.sm};
    background-color: ${(props) => props.theme.input.bg};
  }

  .search:focus {
    outline: none;
    border-color: ${(props) => props.theme.input.focusBorder};
  }

  h3 {
    font-weight: 600;
  }

  .muted,
  .description {
    color: ${(props) => props.theme.colors.text.muted};
  }

  .error {
    color: ${(props) => props.theme.colors.text.danger};
  }

  .refresh {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    text-align: left;
    color: ${(props) => props.theme.textLink};
  }

  .entry {
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 0.25rem 0.5rem;
    text-align: left;
    border-radius: ${(props) => props.theme.border.radius.sm};
  }

  .name,
  .description,
  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .saved {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.15rem 0.5rem 0.15rem 1.25rem;
    border-radius: ${(props) => props.theme.border.radius.sm};
  }

  .title {
    flex: 1;
    min-width: 0;
    text-align: left;
  }

  .action {
    color: ${(props) => props.theme.colors.text.muted};
    visibility: hidden;
  }

  .saved:hover .action,
  .saved:focus-within .action {
    visibility: visible;
  }

  .entry:hover,
  .saved:hover,
  .active {
    background-color: ${(props) => props.theme.dropdown.hoverBg};
  }
`;

export default StyledWrapper;
