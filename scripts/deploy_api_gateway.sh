#!/bin/bash

DESCRIPTION="Automated Deployment"
STAGE_DESCRIPTION="${ENV}-Stage"
MAX_RETRIES=5
RETRY_DELAY=10
DEPLOYMENT_FAILED=0

# Function to create deployment with retry logic for rate limiting
create_deployment() {
    local api_id=$1
    local attempt=1

    while [ $attempt -le $MAX_RETRIES ]; do
        echo "Attempt $attempt of $MAX_RETRIES for API ID: $api_id"

        # Capture both stdout and stderr
        OUTPUT=$(aws apigateway create-deployment \
            --rest-api-id "$api_id" \
            --stage-name "$ENV" \
            --region "$AWS_DEFAULT_REGION" \
            --description "$DESCRIPTION" \
            --stage-description "$STAGE_DESCRIPTION" \
            --profile "$ORG-$ENV-$ACCOUNT" 2>&1)
        EXIT_CODE=$?

        if [ $EXIT_CODE -eq 0 ]; then
            echo "Deployment created successfully for API ID: $api_id"
            echo "$OUTPUT"
            return 0
        fi

        # Check for "No integration defined" error - this is a critical failure
        if echo "$OUTPUT" | grep -qi "No integration defined"; then
            echo "CRITICAL ERROR: No integration defined for API ID: $api_id"
            echo "$OUTPUT"
            return 2
        fi

        # Check for TooManyRequestsException - retry with backoff
        if echo "$OUTPUT" | grep -qi "TooManyRequestsException\|Too Many Requests\|Rate exceeded"; then
            echo "Rate limit exceeded. Waiting ${RETRY_DELAY} seconds before retry..."
            sleep $RETRY_DELAY
            # Exponential backoff
            RETRY_DELAY=$((RETRY_DELAY * 2))
            attempt=$((attempt + 1))
            continue
        fi

        # Other errors - fail immediately
        echo "Error: Failed to create deployment for API ID: $api_id"
        echo "$OUTPUT"
        return 1
    done

    echo "Error: Max retries ($MAX_RETRIES) exceeded for API ID: $api_id"
    return 1
}

# Fetch all REST APIs with names starting with "om-saas"
REST_API_IDS=$(aws apigateway get-rest-apis \
    --region "$AWS_DEFAULT_REGION" \
    --profile "$ORG-$ENV-$ACCOUNT" \
    --query "items[?starts_with(name, 'om-saas')].id" \
    --output text)

if [ $? -ne 0 ]; then
    echo "Error: Failed to fetch REST API IDs"
    exit 1
fi

if [ -z "$REST_API_IDS" ]; then
    echo "No REST APIs found with prefix 'om-saas'."
    exit 0
fi

echo "Found REST APIs with prefix 'om-saas': $REST_API_IDS"

# Loop through each matching REST API ID and create a deployment
for REST_API_ID in $REST_API_IDS; do
    echo "======================================================"
    echo "*** Creating deployment for API ID: $REST_API_ID ***"

    # Reset retry delay for each API
    RETRY_DELAY=10

    create_deployment "$REST_API_ID"
    RESULT=$?

    if [ $RESULT -eq 2 ]; then
        echo "FATAL: 'No integration defined' error detected. Failing the stage."
        exit 1
    elif [ $RESULT -ne 0 ]; then
        echo "Error: Deployment failed for API ID: $REST_API_ID"
        DEPLOYMENT_FAILED=1
    fi

    echo "======================================================"
    sleep 4s
done

if [ $DEPLOYMENT_FAILED -eq 1 ]; then
    echo "One or more deployments failed. Failing the stage."
    exit 1
fi

echo "All deployments completed successfully for APIs with prefix 'om-saas'."
