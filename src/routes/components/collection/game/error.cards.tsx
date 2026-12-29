function GameError({ prepareError }: { prepareError: Error | null }) {
  return (
    prepareError !== null && (
      <p className="daily-form-error" role="alert">
        {prepareError.message}
      </p>
    )
  );
}

export default GameError;
