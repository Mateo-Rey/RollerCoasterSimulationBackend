# WebSocket Theme Park Server Documentation

## Table of Contents
1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Project Structure](#project-structure)
4. [Core Systems](#core-systems)
5. [API Reference](#api-reference)
6. [Configuration](#configuration)
7. [Usage Examples](#usage-examples)
8. [Development Guide](#development-guide)
9. [Troubleshooting](#troubleshooting)

## Overview

The WebSocket Theme Park Server is a real-time single player game server that manages a theme park simulation with guests, rides, zones, and a prestige system. The server handles multiple client connections (React frontend and Unreal Engine game client) and provides real-time updates for all game events.

### Key Features
- **Real-time Guest Management**: Spawn and track guests across multiple zones
- **Ride Operations**: Queue management, ride capacity, and operations
- **Prestige System**: Multi-layered progression with upgrades and milestones
- **Dynamic Difficulty**: Scaling challenges based on prestige level
- **Zone Upgrades**: Improve ride capacity, speed, and queue sizes
- **Global Upgrades**: Park-wide improvements and temporary boosts

## Architecture

The server follows a modular architecture pattern with clear separation of concerns:

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   WebSocket     │    │     Message     │    │    Handler      │
│   Connection    │───▶│    Routing      │───▶│   Execution     │
│                 │    │                 │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │                       │
         ▼                       ▼                       ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Game State    │    │    Broadcast    │    │   Validation    │
│   Management    │    │    System       │    │   & Helpers     │
│                 │    │                 │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

## Project Structure

```

├── config/                 # Configuration and constants
│   ├── constants.ts        # Game constants and base costs
│   ├── prestige.ts         # Prestige upgrades and milestones
│   └── types.ts            # TypeScript interfaces and types
├── handlers/               # Message event handlers
│   ├── index.ts            # Handler exports
│   ├── gameHandlers.ts     # Game mechanics handlers
│   ├── prestigeHandlers.ts # Prestige system handlers
│   └── rideHandlers.ts     # Ride operation handlers
├── game/                   # Core game logic
│   ├── gameState.ts        # Centralized game state management
│   ├── prestigeSystem.ts   # Prestige calculations and logic
│   └── difficultySystem.ts # Dynamic difficulty scaling
├── helpers/                # Utility functions
│   ├── broadcast.ts        # WebSocket broadcasting utilities
│   ├── calculations.ts     # Mathematical calculations
│   └── validation.ts       # Input validation helpers
├── utils/                  # External utilities
│   └── utils.ts            # Guest management utilities
├── schema.ts               # Data schemas (Guest, Zone, Message)
├── zones.json              # Zone configuration data
└── server.ts               # Main server entry point
```

## Core Systems

### 1. Game State Management

The `GameState` class centralizes all game data:

```typescript
class GameState {
  public balance: number          // Player's money
  public guestCounter: number     // Total guests spawned
  public prestige: number         // Current prestige level
  public prestigePoints: number   // Available prestige points
  
  public readonly guests: Map<string, Guest>           // Active guests
  public readonly zones: Map<string, Zone>             // Park zones
  public readonly prestigeUpgrades: Map<string, number> // Upgrade levels
  public readonly unlockedFeatures: Set<string>       // Unlocked features
}
```

### 2. Prestige System

A multi-layered progression system with:

#### Prestige Upgrades
- **Money Boost**: Increases ride revenue (15% per level)
- **Guest Patience**: Counteracts difficulty increases (3s per level)
- **Starting Capital**: Begin with more money (75 per level)
- **Upgrade Efficiency**: Reduces upgrade costs (8% per level)
- **Damage Control**: Reduces penalties (10% per level)

#### Milestone Rewards
- **Bronze Tier** (Prestige 3): Automation features
- **Silver Tier** (Prestige 6): New zone unlock
- **Gold Tier** (Prestige 9): Advanced management tools

### 3. Difficulty Scaling

Dynamic difficulty that increases with prestige:

```typescript
interface DifficultyScaling {
  frustrationSpeedMultiplier: number;  // Guest patience reduction
  leavingPenaltyMultiplier: number;    // Money lost multiplier
  upgradeCostMultiplier: number;       // Cost increase multiplier
}
```

### 4. Zone Management

Each zone has configurable properties:
- **Queue Capacity**: Maximum guests in line
- **Ride Capacity**: Guests per ride cycle
- **Ride Time**: Duration of each ride
- **Ticket Price**: Revenue per guest

## API Reference

### WebSocket Message Format

All messages follow this structure:
```typescript
{
  EventType: string,
  EventTimestamp: string,
  Source: { ClientType: string },
  Data: any
}
```

### Client → Server Events

#### Game Operations
```typescript
// Add guests to ride
{
  EventType: "addToRide",
  Data: { guests: string } // JSON array of guest IDs
}

// Start a ride
{
  EventType: "startRide",
  Data: { zoneId: string, guests: string[] }
}

// Ride completed
{
  EventType: "rideEnded",
  Data: string // zoneId
}
```

#### Upgrades
```typescript
// Zone upgrade
{
  EventType: "zoneUpgrade",
  Data: { 
    zoneId: string,
    upgradeType: "reduceRideTime" | "increaseQueueCapacity" | "increaseRideCapacity"
  }
}

// Global upgrade
{
  EventType: "globalUpgrade",
  Data: { 
    upgradeType: "moneyMultiplier" | "extendGuestTimersTemporary" | "freezeGuestTimers"
  }
}
```

#### Prestige System
```typescript
// Purchase prestige upgrade
{
  EventType: "purchasePrestigeUpgrade",
  Data: { upgradeId: string }
}

// Reset for prestige
{
  EventType: "prestigeReset",
  Data: {}
}
```

### Server → Client Events

#### Game State Updates
```typescript
// Regular park data broadcast
{
  EventType: "parkData",
  Data: {
    zones: Record<string, Zone>,
    guests: Record<string, Guest>,
    balance: number,
    prestige: number,
    prestigePoints: number,
    bonuses: GameBonuses,
    difficulty: DifficultyScaling,
    unlockedFeatures: string[],
    prestigeUpgrades: PrestigeUpgrade[],
    currentUpgrades: Record<string, number>,
    prestigeRequirement: number
  }
}

// Guest spawned
{
  EventType: "guestData",
  Data: { [guestId]: string } // "zoneId,position"
}

// Guest left frustrated
{
  EventType: "guestLeft",
  Data: {
    guestId: string,
    penalty: number,
    message: string
  }
}
```

#### System Events
```typescript
// Game over (negative balance)
{
  EventType: "gameOver",
  Data: {}
}

// Prestige milestone unlocked
{
  EventType: "milestoneUnlocked",
  Data: {
    milestone: MilestoneReward,
    newFeatures: string[]
  }
}
```

## Configuration

### Constants (`config/constants.ts`)
```typescript
export const PORT = 8080;
export const GUEST_SPAWN_INTERVAL = 1000;

export const BASE_COSTS = {
  REDUCE_RIDE_TIME: 150,
  INCREASE_QUEUE_CAPACITY: 300,
  INCREASE_RIDE_CAPACITY: 350,
  MONEY_MULTIPLIER: 500,
  EXTEND_GUEST_TIMERS: 250,
  FREEZE_GUEST_TIMERS: 100,
};
```

### Prestige Configuration (`config/prestige.ts`)
Modify upgrade costs, effects, and milestone rewards here.

### Zone Configuration (`zones.json`)
```json
[
  {
    "zoneId": "1",
    "zoneName": "Roller Coaster",
    "queueCapacity": 5,
    "rideCapacity": 3,
    "rideTime": 10,
    "ticketPrice": 25,
    "queueCount": 0,
    "rideCount": 0,
    "isRunning": false
  }
]
```

## Installation & Setup

### Prerequisites
- Node.js 16+
- TypeScript
- WebSocket-compatible clients

### Installation
```bash
# Clone repository
git clone [https://github.com/Falcons-Creative-Group/RollerCoasterWSS.git]
cd RollerCoasterWSS

# Install dependencies
npm install

# Start server
npx ts-node server.ts
```

## Usage Examples

### Basic Client Connection
```typescript
const ws = new WebSocket('ws://localhost:8080');

// Identify client type
ws.send(JSON.stringify({
  EventType: "identify",
  Data: { client: "react" }
}));

// Listen for park updates
ws.on('message', (data) => {
  const message = JSON.parse(data.toString());
  if (message.EventType === 'parkData') {
    console.log('Park state:', message.Data);
  }
});
```

### Upgrading a Zone
```typescript
// Reduce ride time for zone 1
ws.send(JSON.stringify({
  EventType: "zoneUpgrade",
  EventTimestamp: new Date().toISOString(),
  Source: { ClientType: "react" },
  Data: {
    zoneId: "1",
    upgradeType: "reduceRideTime"
  }
}));
```

### Prestige Reset
```typescript
// Reset for prestige (requires sufficient balance)
ws.send(JSON.stringify({
  EventType: "prestigeReset",
  EventTimestamp: new Date().toISOString(),
  Source: { ClientType: "react" },
  Data: {}
}));
```

## Development Guide

### Adding New Features

#### 1. New Event Handler
```typescript
// 1. Add to handlers/gameHandlers.ts
export function handleNewFeature(message: any, wss: any) {
  // Implementation
}

// 2. Add to handlers/index.ts
export { handleNewFeature } from './gameHandlers';

// 3. Add to server.ts message switch
case "newFeature":
  handleNewFeature(message, wss);
  break;
```

#### 2. New Prestige Upgrade
```typescript
// Add to config/prestige.ts
{
  id: "newUpgrade",
  name: "New Upgrade",
  description: "Does something cool",
  cost: 3,
  maxLevel: 10,
  effect: (level) => 0.1 * level
}
```

#### 3. New Validation
```typescript
// Add to helpers/validation.ts
export function validateNewFeature(data: any): boolean {
  // Validation logic
  return true;
}
```

### Performance Considerations

#### Memory Management
- Guest cleanup on ride completion
- Zone state resets on disconnection
- Map-based storage for O(1) lookups

#### Broadcasting Optimization
- Client type filtering
- Selective event broadcasting
- Batch updates where possible

#### State Synchronization
- Atomic operations for balance changes
- Consistent state updates
- Race condition prevention

## Troubleshooting

### Common Issues

#### 1. WebSocket Connection Failed
```
Error: connect ECONNREFUSED 127.0.0.1:8080
```
**Solution**: Ensure server is running and port 8080 is available.

#### 2. Guest Spawn Issues
```
Warning: All zones full
```
**Solution**: Check zone queue capacity and guest cleanup logic.

#### 3. Prestige Calculation Errors
```
Error: Cannot read property 'effect' of undefined
```
**Solution**: Verify upgrade IDs match configuration in `config/prestige.ts`.

#### 4. Balance Going Negative
```
Event: gameOver
```
**Solution**: Check penalty calculations and upgrade costs.
