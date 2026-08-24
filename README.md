# Enterprise Contact Center Management System with AWS Connect Integration

A comprehensive contact center management solution that integrates with Amazon Connect to provide advanced call routing, real-time monitoring, reporting, and multi-channel communication capabilities including voice, chat, email, SMS, and social media.

The system provides a unified interface for contact center operations with real-time agent monitoring, detailed reporting, workflow automation, and omnichannel customer engagement. It enables organizations to efficiently manage customer interactions across multiple channels while providing supervisors with powerful tools for workforce optimization and quality management.

## Repository Structure
```
.
├── Customer_lambdas/           # Customer-specific Lambda functions
│   ├── custom-chat-widget/     # Chat widget integration functions
│   ├── Lambda/                 # Core Lambda functions for customer operations
│   └── social-media-int/       # Social media integration functions
├── lambda_functions/           # Main Lambda function groups
│   ├── adminAPIs/             # Administrative API functions for system configuration
│   ├── agent-supervisor-APis/ # Agent and supervisor functionality APIs
│   ├── Auth-APIs/             # Authentication and authorization functions
│   ├── Master_configurations/ # System-wide configuration management
│   ├── omniChat/             # Omnichannel chat functionality
│   ├── reportingAPIs/        # Reporting and analytics functions
│   ├── supervisorAPIs/       # Supervisor-specific monitoring functions
│   ├── syncingAPIs/          # Data synchronization with AWS Connect
│   ├── thirdParty_Integrations/ # External service integrations
│   └── Websocket APIS/       # Real-time WebSocket communication
├── modules/                   # Terraform infrastructure modules
│   ├── api_gateway/          # API Gateway configuration
│   ├── lambda_function/      # Lambda function infrastructure
│   ├── parameter_store/      # AWS Parameter Store configuration
│   └── secret_manager/       # AWS Secrets Manager configuration
└── SQL_Scripts/              # Database initialization and migration scripts
```

## Usage Instructions
### Prerequisites
- AWS Account with appropriate permissions
- Amazon Connect instance
- Node.js 14.x or later
- AWS CLI configured with appropriate credentials
- MySQL/Aurora database instance
- Redis cache instance for real-time data

### Installation

1. Clone the repository:
```bash
git clone [repository-url]
cd [repository-name]
```

2. Install dependencies:
```bash
npm install
```

3. Configure environment variables:
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. Deploy infrastructure:
```bash
# Initialize Terraform
terraform init

# Plan deployment
terraform plan

# Apply infrastructure
terraform apply
```

### Quick Start
1. Configure Amazon Connect instance:
```bash
# Run setup script
./scripts/setup_connect.sh
```

2. Initialize database:
```bash
# Run SQL initialization scripts
mysql -h [host] -u [user] -p < SQL_Scripts/3.0.0/scripts.sql
```

3. Deploy Lambda functions:
```bash
# Deploy all function groups
./scripts/deploy_all.sh
```

### More Detailed Examples
1. Setting up a new agent:
```javascript
// Create agent profile
const agentProfile = {
  username: "agent1",
  routingProfile: "default",
  securityProfile: "agent"
};

await createAgent(agentProfile);
```

2. Configuring chat widget:
```javascript
// Initialize chat widget
const chatConfig = {
  instanceId: "your-connect-instance",
  contactFlowId: "your-flow-id",
  apiGateway: "your-api-gateway"
};

initializeChatWidget(chatConfig);
```

### Troubleshooting
1. Connection Issues
- Check AWS credentials configuration
- Verify VPC settings for Lambda functions
- Ensure security groups allow necessary traffic

2. Real-time Updates Not Working
- Check WebSocket connection status
- Verify Redis cache connectivity
- Enable debug logging:
```bash
export DEBUG=true
```

## Data Flow
The system processes customer interactions through multiple channels with real-time synchronization.

```ascii
[Customer] --> [API Gateway] --> [Lambda Functions]
                                      |
                                      v
[Agent UI] <-- [WebSocket] <-- [Redis Cache]
                                      ^
                                      |
                               [Amazon Connect]
```

Component interactions:
- API Gateway routes incoming requests to appropriate Lambda functions
- Lambda functions process business logic and update database
- WebSocket connections maintain real-time state
- Redis cache provides fast access to frequently used data
- Amazon Connect handles voice channel routing
- Database stores persistent data and configurations

## Infrastructure
The system is deployed using Terraform with the following key resources:

Lambda Functions:
- Administrative APIs for system configuration
- Agent/Supervisor APIs for operational functions
- Authentication APIs for security
- Reporting APIs for analytics

API Gateway:
- REST APIs for system operations
- WebSocket APIs for real-time communications

Storage:
- RDS for persistent data
- Redis for caching
- S3 for file storage

Monitoring:
- CloudWatch for logging
- X-Ray for tracing
- CloudTrail for audit