// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract AgentPayEscrow {
    address public owner; // Your backend wallet address
    mapping(address => uint256) public balances;

    event Deposited(address indexed user, uint256 amount);
    event UsageDeducted(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);

    constructor() {
        owner = msg.sender; // The backend server controls the deductions
    }

    // 1. User deposits $MSTC into the smart contract
    function deposit() external payable {
        require(msg.value > 0, "Must deposit an amount greater than 0");
        balances[msg.sender] += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    // 2. Backend automatically deducts the 0.001 micro-fee after an AI prompt
    function deductUsage(address user, uint256 amount) external {
        require(msg.sender == owner, "Only the backend can deduct usage fees");
        require(balances[user] >= amount, "User has insufficient escrow balance");
        
        balances[user] -= amount;
        emit UsageDeducted(user, amount);
    }

    // 3. The Escape Hatch: User withdraws remaining funds at any time
    function withdraw(uint256 amount) external {
        require(balances[msg.sender] >= amount, "Insufficient balance");
        
        balances[msg.sender] -= amount;
        payable(msg.sender).transfer(amount);
        emit Withdrawn(msg.sender, amount);
    }

    // Read function for the frontend/backend to check live balances
    function getUserBalance(address user) external view returns (uint256) {
        return balances[user];
    }
}