import React from "react";
import styled from "styled-components";
import { ROUTE_MAP_URL, ROUTE_STOPS } from "../../data/route";

/** As três paradas da rota, em linha, com o link do mapa. */
const RouteStops: React.FC = () => (
  <Card>
    <h3>A rota que seguimos: 25 km</h3>
    <ol>
      {ROUTE_STOPS.map(stop => (
        <li key={stop.name}>
          <strong>{stop.name}</strong>
          <span>{stop.detail}</span>
        </li>
      ))}
    </ol>
    <a href={ROUTE_MAP_URL} target="_blank" rel="noopener noreferrer">
      Ver a rota no Google Maps
    </a>
  </Card>
);

const Card = styled.div`
  padding: 28px 26px;
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.colors.primary};
  color: #fff;

  h3 {
    margin: 0 0 22px;
    font-size: 1.3rem;
    color: #fff;
  }

  ol {
    list-style: none;
    margin: 0 0 24px;
    padding: 0;
  }

  li {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 0 0 24px 32px;
    line-height: 1.5;
  }

  li:last-child {
    padding-bottom: 0;
  }

  li::before {
    content: "";
    position: absolute;
    left: 0;
    top: 5px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.gold};
  }

  li:not(:last-child)::after {
    content: "";
    position: absolute;
    left: 6px;
    top: 24px;
    bottom: 0;
    border-left: 2px dashed ${({ theme }) => theme.colors.goldSoft};
  }

  li span {
    color: #dbe1f5;
  }

  a {
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    padding: 10px 22px;
    border-radius: ${({ theme }) => theme.radius.pill};
    background: ${({ theme }) => theme.colors.gold};
    color: ${({ theme }) => theme.colors.primary};
    font-weight: 700;
    text-decoration: none;
  }

  a:hover {
    background: ${({ theme }) => theme.colors.goldSoft};
  }

  a:focus-visible {
    outline: 3px solid #fff;
    outline-offset: 3px;
  }
`;

export default RouteStops;
