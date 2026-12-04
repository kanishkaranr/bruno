import React from 'react';
import McpCatalog from 'components/RequestPane/McpCatalog';
import McpCallEditor from '../McpCallEditor';
import StyledWrapper from './StyledWrapper';

const McpCalls = ({ item, collection }) => (
  <StyledWrapper>
    <McpCatalog item={item} collection={collection} />
    <McpCallEditor item={item} collection={collection} />
  </StyledWrapper>
);

export default McpCalls;
