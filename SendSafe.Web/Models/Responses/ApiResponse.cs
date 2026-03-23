namespace SendSafe.Web.Models.Responses
{
    public class ApiResponse<T>
    {
        public string StatusCode { get; set; } = "200";
        public string Message { get; set; } = "Success";
        public bool IsSuccessful { get; set; } = true;
        public T? Data { get; set; }
    }
}