class Tile {
    constructor(val, x, y) {
        this.value = val;
        this.x = x;
        this.y = y;
        this.element = document.createElement('div');
        this.element.classList.add('tile', 'tile-new');
        this.element.dataset.value = this.value;
        this.element.textContent = this.value;
        this.updatePosition();
    }
    
    updatePosition() {
        this.element.style.setProperty('--col', this.x);
        this.element.style.setProperty('--row', this.y);
    }
    
    updateValue(newVal) {
        this.value = newVal;
        this.element.dataset.value = this.value;
        this.element.textContent = this.value;
        this.element.classList.remove('tile-new', 'tile-merged');
        // trigger reflow
        void this.element.offsetWidth;
        this.element.classList.add('tile-merged');
    }

    remove() {
        if (this.element.parentNode) {
            this.element.parentNode.removeChild(this.element);
        }
    }
}

class Game2048 {
    constructor() {
        this.gridSize = 4;
        this.grid = Array(this.gridSize).fill().map(() => Array(this.gridSize).fill(null));
        this.score = 0;
        this.bestScore = localStorage.getItem('bestScore2048') || 0;
        this.gameOver = false;
        this.gameWon = false;
        this.keepPlaying = false;

        this.tileContainer = document.getElementById('tile-container');
        this.scoreElem = document.getElementById('score');
        this.bestScoreElem = document.getElementById('best-score');
        this.messageElem = document.getElementById('game-message');
        this.messageText = document.getElementById('game-message-text');

        this.bestScoreElem.textContent = this.bestScore;

        document.getElementById('restart-btn').addEventListener('click', () => this.restart());
        document.getElementById('retry-btn').addEventListener('click', () => this.restart());
        
        // Let's debounce handleInput to avoid double slides before transitions finish
        this.isMoving = false;
        document.addEventListener('keydown', this.handleInput.bind(this));
        
        this.setupTouchEvents();

        this.restart();
    }

    setupTouchEvents() {
        let touchStartX = 0;
        let touchStartY = 0;
        
        document.addEventListener('touchstart', (e) => {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
        }, {passive: false});
        
        document.addEventListener('touchend', (e) => {
            if (this.isMoving || this.gameOver || (this.gameWon && !this.keepPlaying)) return;
            
            const touchEndX = e.changedTouches[0].clientX;
            const touchEndY = e.changedTouches[0].clientY;
            const dx = touchEndX - touchStartX;
            const dy = touchEndY - touchStartY;
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);
            
            if (Math.max(absDx, absDy) > 30) {
                if (absDx > absDy) {
                    if (dx > 0) this.move('right');
                    else this.move('left');
                } else {
                    if (dy > 0) this.move('down');
                    else this.move('up');
                }
            }
        });

        // Prevent default scrolling on game container
        const gameContainer = document.querySelector('.game-container');
        if(gameContainer) {
            gameContainer.addEventListener('touchmove', (e) => e.preventDefault(), {passive: false});
        }
    }

    restart() {
        // Remove all DOM elements
        this.tileContainer.innerHTML = '';
        this.grid = Array(this.gridSize).fill().map(() => Array(this.gridSize).fill(null));
        this.score = 0;
        this.gameOver = false;
        this.gameWon = false;
        this.keepPlaying = false;
        
        this.messageElem.classList.remove('active', 'game-won');
        this.updateScore(0);
        
        this.addRandomTile();
        this.addRandomTile();
    }

    addRandomTile() {
        const emptyCells = [];
        for (let r = 0; r < this.gridSize; r++) {
            for (let c = 0; c < this.gridSize; c++) {
                if (!this.grid[r][c]) {
                    emptyCells.push({r, c});
                }
            }
        }
        if (emptyCells.length > 0) {
            const index = Math.floor(Math.random() * emptyCells.length);
            const cell = emptyCells[index];
            const val = Math.random() < 0.9 ? 2 : 4;
            const tile = new Tile(val, cell.c, cell.r);
            this.grid[cell.r][cell.c] = tile;
            this.tileContainer.appendChild(tile.element);
        }
    }

    handleInput(e) {
        if (this.isMoving || this.gameOver || (this.gameWon && !this.keepPlaying)) return;
        
        let moved = false;
        switch (e.key) {
            case 'ArrowUp':
            case 'w':
                moved = this.move('up');
                break;
            case 'ArrowDown':
            case 's':
                moved = this.move('down');
                break;
            case 'ArrowLeft':
            case 'a':
                moved = this.move('left');
                break;
            case 'ArrowRight':
            case 'd':
                moved = this.move('right');
                break;
        }
        
        if (moved) {
            e.preventDefault();
        }
    }

    move(direction) {
        let boardChanged = false;
        let scoreIncrement = 0;

        const mergeQueue = [];
        const moveQueue = [];

        // Determine traversal order
        const getTraversals = (dir) => {
            const traversals = { x: [], y: [] };
            for (let pos = 0; pos < this.gridSize; pos++) {
                traversals.x.push(pos);
                traversals.y.push(pos);
            }
            if (dir === 'right') traversals.x.reverse();
            if (dir === 'down') traversals.y.reverse();
            return traversals;
        };

        const traversals = getTraversals(direction);
        const vectors = {
            'up': { x: 0, y: -1 },
            'right': { x: 1, y: 0 },
            'down': { x: 0, y: 1 },
            'left': { x: -1, y: 0 }
        };
        const vector = vectors[direction];

        // Reset merged state
        for (let r = 0; r < this.gridSize; r++) {
            for (let c = 0; c < this.gridSize; c++) {
                if (this.grid[r][c]) {
                    this.grid[r][c].element.classList.remove('tile-new', 'tile-merged');
                    this.grid[r][c].mergedFrom = null; 
                }
            }
        }

        const findFarthestPosition = (cell, currentVector) => {
            let previous;
            do {
                previous = cell;
                cell = { x: previous.x + currentVector.x, y: previous.y + currentVector.y };
            } while (this.withinBounds(cell) && !this.grid[cell.y][cell.x]);

            return {
                farthest: previous,
                next: cell // Used to check if we can merge
            };
        };

        traversals.y.forEach(r => {
            traversals.x.forEach(c => {
                const cell = { x: c, y: r };
                const tile = this.grid[r][c];

                if (tile) {
                    const positions = findFarthestPosition(cell, vector);
                    const next = positions.next;

                    // Can merge
                    if (this.withinBounds(next) && 
                        this.grid[next.y][next.x] && 
                        this.grid[next.y][next.x].value === tile.value && 
                        !this.grid[next.y][next.x].mergedFrom) 
                    {
                        const targetTile = this.grid[next.y][next.x];
                        
                        // Move this tile to the merged position
                        this.grid[r][c] = null;
                        
                        // We will remove current tile, update targetTile value
                        const newValue = tile.value * 2;
                        scoreIncrement += newValue;
                        
                        targetTile.mergedFrom = tile;
                        
                        moveQueue.push(() => {
                            tile.x = next.x;
                            tile.y = next.y;
                            tile.updatePosition();
                            // Increase Z-index to animate properly under the target tile visually
                            tile.element.style.zIndex = "0";
                            targetTile.element.style.zIndex = "10";
                        });

                        mergeQueue.push(() => {
                            targetTile.updateValue(newValue);
                            tile.remove();
                        });

                        boardChanged = true;
                    } 
                    // Can slide
                    else if (positions.farthest.x !== cell.x || positions.farthest.y !== cell.y) {
                        this.grid[r][c] = null;
                        this.grid[positions.farthest.y][positions.farthest.x] = tile;
                        
                        moveQueue.push(() => {
                            tile.x = positions.farthest.x;
                            tile.y = positions.farthest.y;
                            tile.updatePosition();
                        });
                        
                        boardChanged = true;
                    }
                }
            });
        });

        if (boardChanged) {
            this.isMoving = true;
            
            // Execute moves
            moveQueue.forEach(fn => fn());

            if (scoreIncrement > 0) {
                this.updateScore(scoreIncrement);
            }

            // Wait for transition to finish (100ms in CSS)
            setTimeout(() => {
                mergeQueue.forEach(fn => fn());
                this.addRandomTile();
                this.isMoving = false;
                this.checkGameStatus();
            }, 100);
        }

        return boardChanged;
    }

    withinBounds(position) {
        return position.x >= 0 && position.x < this.gridSize && position.y >= 0 && position.y < this.gridSize;
    }

    updateScore(increment) {
        if (increment > 0) {
            this.score += increment;
            this.scoreElem.textContent = this.score;

            const addition = document.getElementById('score-addition');
            addition.textContent = `+${increment}`;
            addition.classList.remove('active');
            void addition.offsetWidth;
            addition.classList.add('active');

            if (this.score > this.bestScore) {
                this.bestScore = this.score;
                this.bestScoreElem.textContent = this.bestScore;
                localStorage.setItem('bestScore2048', this.bestScore);
            }
        } else if (increment === 0) {
            // reset
            this.scoreElem.textContent = this.score;
        }
    }

    checkGameStatus() {
        if (this.score > 0 && this.hasWon() && !this.keepPlaying) {
            this.gameWon = true;
            this.messageText.textContent = "¡Ganaste!";
            this.messageElem.classList.add('active', 'game-won');
            const retryBtn = document.querySelector('.lower button');
            retryBtn.textContent = "Sigue Jugando";
            retryBtn.onclick = () => {
                this.keepPlaying = true;
                this.messageElem.classList.remove('active', 'game-won');
            };
            return;
        }

        if (!this.movesAvailable()) {
            this.gameOver = true;
            this.messageText.textContent = "Game Over!";
            this.messageElem.classList.add('active');
            const retryBtn = document.querySelector('.lower button');
            retryBtn.textContent = "Inténtalo de nuevo";
            retryBtn.onclick = () => {
                this.restart();
                retryBtn.textContent = "Inténtalo de nuevo";
            };
        }
    }

    hasWon() {
        if(this.gameWon) return true;
        for (let r = 0; r < this.gridSize; r++) {
            for (let c = 0; c < this.gridSize; c++) {
                if (this.grid[r][c] && this.grid[r][c].value >= 2048) {
                    return true;
                }
            }
        }
        return false;
    }

    movesAvailable() {
        for (let r = 0; r < this.gridSize; r++) {
            for (let c = 0; c < this.gridSize; c++) {
                if (!this.grid[r][c]) return true; // Empty cell
                
                // Matches neighbor?
                const val = this.grid[r][c].value;
                if (c < this.gridSize - 1 && this.grid[r][c+1] && this.grid[r][c+1].value === val) return true;
                if (r < this.gridSize - 1 && this.grid[r+1][c] && this.grid[r+1][c].value === val) return true;
            }
        }
        return false;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new Game2048();
});
