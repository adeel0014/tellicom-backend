#!/bin/bash
      thirdparty_ecr_repo="${ORG}-${ACCOUNT}-${ENV}-thirdparty-apis-images"
      if ! aws ecr describe-repositories --repository-names "$thirdparty_ecr_repo" --profile $ORG-$ENV-$ACCOUNT >/dev/null 2>&1; then
        aws ecr create-repository --repository-name "$thirdparty_ecr_repo" --region "$AWS_DEFAULT_REGION" --profile $ORG-$ENV-$ACCOUNT
      fi
      # cd ..
      ls
      js_directory="./lambda_functions/thirdParty_Integrations"

      cd "$js_directory" || exit

      aws ecr get-login-password --region $AWS_DEFAULT_REGION --profile $ORG-$ENV-$ACCOUNT | docker login --username AWS --password-stdin $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com

      # Check if helpers directory exists
      helpers_exists=false
      if [ -d "helpers" ]; then
        helpers_exists=true
        echo "Helpers directory found, will be included in all lambda builds"
      fi

      # Loop through each JavaScript file in the current directory
for js_file in *.js; do
    # List the contents of the current directory
    ls

    # Extract the filename without the extension and convert it to lowercase
    folder_name=$(echo "${js_file%.*}" | tr '[:upper:]' '[:lower:]')
    
    # Convert the entire filename to lowercase
    js_file_lowercase=$(echo "$js_file" | tr '[:upper:]' '[:lower:]')

    # Create a directory named after the lowercase filename without the extension
    mkdir "$folder_name"

    # Move the original JavaScript file into the newly created directory, renaming it to lowercase
    mv "$js_file" "$folder_name/$js_file_lowercase"

    # Copy helpers directory if it exists
    if [ "$helpers_exists" = true ]; then
      cp -r helpers "$folder_name/"
    fi

    # Change into the newly created directory
    cd "$folder_name" || exit

    # Create a Dockerfile in the current directory with specified content
    echo "FROM $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/${ORG}-${ACCOUNT}-${ENV}-ecr-lambda-layer-repo:lambda-layer-$version" > Dockerfile
    if [ "$helpers_exists" = true ]; then
      echo "COPY helpers/ ./helpers/" >> Dockerfile
    fi
    echo "COPY $js_file_lowercase ./" >> Dockerfile
    echo "CMD [\"$folder_name.handler\"]" >> Dockerfile

    # Build the Docker image with a tag matching the folder name
    docker build -t "$folder_name" .

    # Tag the Docker image for pushing to the ECR repository
    docker tag "$folder_name" "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$thirdparty_ecr_repo:$folder_name-$version"

    # Push the Docker image to the specified ECR repository
    docker push "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$thirdparty_ecr_repo:$folder_name-$version"

    # Return to the previous directory
    cd ..

    rm -rf $folder_name
done

# Loop through each Python file in the current directory
for py_file in *.py; do
    # List the contents of the current directory
    ls

    # Extract the filename without the extension and convert it to lowercase
    folder_name=$(echo "${py_file%.*}" | tr '[:upper:]' '[:lower:]')
    
    # Convert the entire filename to lowercase
    py_file_lowercase=$(echo "$py_file" | tr '[:upper:]' '[:lower:]')

    # Create a directory named after the lowercase filename without the extension
    mkdir "$folder_name"

    # Move the original Python file into the newly created directory, renaming it to lowercase
    mv "$py_file" "$folder_name/$py_file_lowercase"

    # Copy helpers directory if it exists
    if [ "$helpers_exists" = true ]; then
      cp -r helpers "$folder_name/"
    fi

    # Change into the newly created directory
    cd "$folder_name" || exit

    # Create a Dockerfile in the current directory with specified content
    echo "FROM public.ecr.aws/lambda/python:3.11" > Dockerfile
    echo "RUN pip install --no-cache-dir requests" >> Dockerfile
    if [ "$helpers_exists" = true ]; then
      echo "COPY helpers/ ./helpers/" >> Dockerfile
    fi
    echo "COPY $py_file_lowercase ./" >> Dockerfile
    echo "CMD [\"$folder_name.lambda_handler\"]" >> Dockerfile

    cat Dockerfile

    # Build the Docker image with a tag matching the folder name
    docker build -t "$folder_name" .

    # Tag the Docker image for pushing to the ECR repository
    docker tag "$folder_name" "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$thirdparty_ecr_repo:$folder_name-$version"

    # Push the Docker image to the specified ECR repository
    docker push "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$thirdparty_ecr_repo:$folder_name-$version"

    # Return to the previous directory
    cd ..

    rm -rf $folder_name
done
